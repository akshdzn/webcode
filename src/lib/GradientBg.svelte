<script lang="ts">
  import { onMount } from 'svelte';

  export interface BokashiParams {
    blend?: number;
    hand?: number;
    tooth?: number;
    tilt?: number;
    curve?: number;
    melt?: number;
    shift?: number;
    glow?: number;
    vivid?: number;
    grit?: number;
  }

  export type GridDistortionMode = 'drag' | 'push' | 'swirl';

  interface Props {
    stops?: string[];
    divs?: number[];
    params?: BokashiParams;
    /** Number of horizontal grid cells (rows match container aspect ratio). */
    grid?: number;
    /** Alias for `grid` — controls the grid cell count. */
    gridSize?: number;
    /** Pointer radius of influence as a fraction of container width (0.01–1). */
    radius?: number;
    /** Alias for `radius` — controls the pointer's radius of influence. */
    influenceRadius?: number;
    /** Push/drag displacement strength. */
    strength?: number;
    /** Alias for `strength` — controls how strongly the pointer pushes the grid. */
    pushInfluence?: number;
    relaxation?: number;
    mode?: GridDistortionMode;
    softness?: number;
    chroma?: number;
    idle?: number;
    clickRipple?: boolean;
    intro?: boolean;
    /** Passive wave distortion amplitude (0 disables passive waves). */
    waveAmount?: number;
    class?: string;
  }

  // Default palette from the provided swatches:
  // CLEAR HANADA (#6078A4), GLAZED AZURE (#1A78FB), RIVER INDIGO (#167FFE),
  // CLEAR HANADA (#3F9EF8), RAIN MIST (#BCCBC8), PLUM BLOOM (#FF8AB5),
  // CORAL GLAZE (#FFA4CB), VIOLET HAZE (#FEF0FF)
  const DEFAULT_STOPS = [
    '#6078A4',
    '#1A78FB',
    '#167FFE',
    '#3F9EF8',
    '#BCCBC8',
    '#FF8AB5',
    '#FFA4CB',
    '#FEF0FF',
  ];

  const DEFAULT_DIVS = [0.1, 0.235, 0.345, 0.435, 0.53, 0.64, 0.81];

  const DEFAULT_PARAMS: Required<BokashiParams> = {
    blend: 85,
    hand: 20,
    tooth: 24,
    tilt: 0,
    curve: 0,
    melt: 0,
    shift: 0,
    glow: 0,
    vivid: 0,
    grit: 0,
  };

  let {
    stops = DEFAULT_STOPS,
    divs = DEFAULT_DIVS,
    params = DEFAULT_PARAMS,
    grid = 32,
    gridSize,
    radius = 0.18,
    influenceRadius,
    strength = 0.15,
    pushInfluence,
    relaxation = 0.96,
    mode = 'drag',
    softness = 0,
    chroma = 0,
    idle = 0.3,
    clickRipple = true,
    intro = true,
    waveAmount = 0.085,
    class: className = '',
  }: Props = $props();

  type Ripple = { x: number; y: number; start: number };

  const MODES: GridDistortionMode[] = ['drag', 'push', 'swirl'];
  const GAIN = 18;
  const RIPPLE_LIFE = 1.6;
  const LUT_SIZE = 1024;

  const VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

  const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uField;
uniform vec2 uGrid;
uniform vec2 uCover;
uniform float uSoftness;
uniform float uChroma;
uniform float uReveal;
uniform float uTime;
uniform float uWaveAmp;
in vec2 vUv;
out vec4 outColor;

vec2 fieldAt(ivec2 cell) {
  return texelFetch(uField, clamp(cell, ivec2(0), ivec2(uGrid) - 1), 0).rg;
}

vec3 sampleImage(vec2 uv) {
  return texture(uImage, (uv - 0.5) * uCover + 0.5).rgb;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 g = uv * uGrid;
  vec2 blocky = fieldAt(ivec2(floor(g)));
  vec2 p = g - 0.5;
  ivec2 base = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 soft = mix(
    mix(fieldAt(base), fieldAt(base + ivec2(1, 0)), f.x),
    mix(fieldAt(base + ivec2(0, 1)), fieldAt(base + ivec2(1, 1)), f.x),
    f.y
  );
  vec2 shift = mix(blocky, soft, uSoftness);
  vec2 wave = vec2(
    sin(uv.y * 3.0 + uTime * 0.45) * 0.18,
    sin(uv.x * 5.2 + uTime * 0.65) * 0.62
      + sin(uv.x * 9.8 - uTime * 0.42 + uv.y * 2.2) * 0.28
      + cos(uv.x * 2.8 + uTime * 0.28 - uv.y * 1.4) * 0.35
  ) * uWaveAmp;
  vec2 baseUv = uv + wave;
  float spread = uChroma * 0.35;
  vec3 color = vec3(
    sampleImage(baseUv - shift * (1.0 + spread)).r,
    sampleImage(baseUv - shift).g,
    sampleImage(baseUv - shift * (1.0 - spread)).b
  );
  outColor = vec4(color * uReveal, uReveal);
}`;

  let rootEl: HTMLElement | undefined;
  let canvasEl: HTMLCanvasElement | undefined;
  let control: { rebuild: () => void; wake: () => void } | undefined;

  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const clamp01 = (v: number) => clamp(v, 0, 1);
  const clampRange = (v: number | undefined, fallback: number, min = 0, max = 100) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
  const fract = (x: number) => x - Math.floor(x);
  const lerp3 = (a: number[], b: number[], t: number) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];

  const hashInt = (x: number, y: number, z: number) => {
    let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };

  function getSettings() {
    return {
      grid: clamp(Math.round(gridSize ?? grid), 2, 120),
      radius: clamp(influenceRadius ?? radius, 0.01, 1),
      strength: Math.max(0, pushInfluence ?? strength),
      relaxation: clamp(relaxation, 0, 0.995),
      mode: MODES.includes(mode) ? mode : ('drag' as GridDistortionMode),
      softness: clamp(softness, 0, 1),
      chroma: clamp(chroma, 0, 2),
      idle: clamp(idle, 0, 1),
      clickRipple,
      intro,
      waveAmount: Math.max(0, waveAmount),
    };
  }

  function hexToOklab(hex: string): number[] {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    const l = Math.cbrt(0.4122214708 * rgb[0] + 0.5363325363 * rgb[1] + 0.0514459929 * rgb[2]);
    const m = Math.cbrt(0.2119034982 * rgb[0] + 0.6806995451 * rgb[1] + 0.1073969566 * rgb[2]);
    const s = Math.cbrt(0.0883024619 * rgb[0] + 0.2817188376 * rgb[1] + 0.6299787005 * rgb[2]);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }

  function oklabToSrgbBytes(L: number, a: number, b: number): [number, number, number] {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    const lin = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    const toByte = (c: number) => {
      const g = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
      return clamp(Math.round(g * 255), 0, 255);
    };
    return [toByte(lin[0]), toByte(lin[1]), toByte(lin[2])];
  }

  function hash2(x: number, y: number): number {
    let a = fract(x * 0.3183099) + 0.1;
    let b = fract(y * 0.3678794) + 0.1;
    const o = a * (a + 19.19) + b * (b + 19.19);
    a += o;
    b += o;
    return fract(a * b);
  }

  function valueNoise(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const s00 = hash2(ix, iy);
    const s10 = hash2(ix + 1, iy);
    const s01 = hash2(ix, iy + 1);
    const s11 = hash2(ix + 1, iy + 1);
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const top = s00 + (s10 - s00) * ux;
    const bot = s01 + (s11 - s01) * ux;
    return top + (bot - top) * uy;
  }

  function buildBoundaries(count: number, customDivs?: number[]): number[] {
    if (customDivs && customDivs.length === count - 1) {
      return [0, ...customDivs, 1];
    }
    const inner = Array.from({ length: Math.max(0, count - 1) }, (_, i) => (i + 1) / count);
    return [0, ...inner, 1];
  }

  function resolveParams(p: BokashiParams): Required<BokashiParams> {
    return {
      blend: clampRange(p.blend, DEFAULT_PARAMS.blend),
      hand: clampRange(p.hand, DEFAULT_PARAMS.hand),
      tooth: clampRange(p.tooth, DEFAULT_PARAMS.tooth),
      tilt: clampRange(p.tilt, DEFAULT_PARAMS.tilt, -100, 100),
      curve: clampRange(p.curve, DEFAULT_PARAMS.curve, -100, 100),
      melt: clampRange(p.melt, DEFAULT_PARAMS.melt, -100, 100),
      shift: clampRange(p.shift, DEFAULT_PARAMS.shift, -100, 100),
      glow: clampRange(p.glow, DEFAULT_PARAMS.glow),
      vivid: clampRange(p.vivid, DEFAULT_PARAMS.vivid, -100, 100),
      grit: clampRange(p.grit, DEFAULT_PARAMS.grit),
    };
  }

  function buildGradientTable(
    palette: string[],
    customDivs: number[] | undefined,
    resolved: Required<BokashiParams>
  ) {
    const count = Math.max(1, palette.length);
    const lab = palette.map(hexToOklab);
    const bounds = buildBoundaries(count, customDivs);
    const centers = lab.map((_, i) => (bounds[i] + bounds[i + 1]) / 2);

    const blendNorm = clamp01(resolved.blend / 100);
    const steepness = 9 * Math.pow(1 - blendNorm, 1.6);
    const meltPow = Math.pow(2, resolved.melt / 100);

    const ease = (t: number) => {
      const y = meltPow === 1 ? t : Math.pow(t, meltPow);
      return steepness < 0.05
        ? y
        : 0.5 + (0.5 * Math.tanh(steepness * (y - 0.5))) / Math.tanh(steepness / 2);
    };

    let raw: number[][] = [];
    for (let i = 0; i < LUT_SIZE; i++) {
      const y = (i + 0.5) / LUT_SIZE;
      if (count === 1 || y <= centers[0]) {
        raw.push(lab[0]);
        continue;
      }
      if (y >= centers[count - 1]) {
        raw.push(lab[count - 1]);
        continue;
      }
      let idx = 0;
      while (idx < count - 2 && y >= centers[idx + 1]) idx++;
      const t = (y - centers[idx]) / Math.max(1e-4, centers[idx + 1] - centers[idx]);
      raw.push(lerp3(lab[idx], lab[idx + 1], ease(t)));
    }

    const sigma = LUT_SIZE * 0.03 * blendNorm;
    if (sigma >= 0.5) {
      const radius = Math.ceil(sigma * 3);
      const weights: number[] = [];
      let total = 0;
      for (let k = -radius; k <= radius; k++) {
        const w = Math.exp(-(k * k) / (2 * sigma * sigma));
        weights.push(w);
        total += w;
      }
      raw = raw.map((_, i) => {
        const acc = [0, 0, 0];
        for (let k = -radius; k <= radius; k++) {
          const sample = raw[clamp(i + k, 0, LUT_SIZE - 1)];
          const w = weights[k + radius] / total;
          acc[0] += sample[0] * w;
          acc[1] += sample[1] * w;
          acc[2] += sample[2] * w;
        }
        return acc;
      });
    }

    if (resolved.shift !== 0) {
      const delta = Math.round((resolved.shift / 100) * 0.3 * raw.length);
      raw = raw.map((_, i) => raw[clamp(i + delta, 0, raw.length - 1)]);
    }
    if (resolved.glow > 0) {
      const g = resolved.glow / 100;
      let peak = 0;
      for (let i = 1; i < raw.length; i++) {
        if (raw[i][0] > raw[peak][0]) peak = i;
      }
      const p = raw[peak];
      const target = [Math.min(1, p[0] + 0.06 * g), p[1] * 0.85, p[2] * 0.85];
      const width = 0.06 + 0.3 * g;
      raw = raw.map((c, i) => {
        const u = (i - peak) / raw.length;
        const w = 0.9 * g * Math.exp(-(u * u) / (width * width));
        return w < 0.002 ? c : lerp3(c, target, w);
      });
    }
    if (resolved.vivid !== 0) {
      const factor =
        resolved.vivid > 0 ? 1 + 0.6 * (resolved.vivid / 100) : 1 + 0.75 * (resolved.vivid / 100);
      raw = raw.map((c) => [c[0], c[1] * factor, c[2] * factor]);
    }

    const lut = new Uint8ClampedArray(LUT_SIZE * 3);
    const dark = new Float32Array(LUT_SIZE);
    for (let i = 0; i < LUT_SIZE; i++) {
      const c = raw[i];
      const [r, g, b] = oklabToSrgbBytes(c[0], c[1], c[2]);
      lut[i * 3] = r;
      lut[i * 3 + 1] = g;
      lut[i * 3 + 2] = b;
      dark[i] = 1 - clamp01(c[0]);
    }

    return {
      lut,
      dark,
      hand: resolved.hand / 100,
      tooth: resolved.tooth / 100,
      tilt: (resolved.tilt * Math.PI) / 180,
      curve: resolved.curve / 100,
      grit: resolved.grit / 100,
    };
  }

  function renderGradientToCanvas(target: HTMLCanvasElement, width: number, height: number) {
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;

    const ctx = target.getContext('2d');
    if (!ctx) return;

    const resolved = resolveParams(params);
    const table = buildGradientTable(stops, divs, resolved);
    const { lut, dark, hand, tooth, tilt, curve, grit } = table;

    const drift = hand > 0 ? new Float32Array(width) : null;
    if (drift) {
      for (let x = 0; x < width; x++) {
        drift[x] = (valueNoise(((x + 0.5) / width) * 2.5 + 7, 0.3) - 0.5) * 2 * hand * 0.05;
      }
    }
    const sinT = Math.sin(tilt);
    const cosT = Math.cos(tilt);
    const moving = Boolean(drift) || tilt !== 0 || curve !== 0;

    const toIdx = (v: number) => clamp(Math.round(v * LUT_SIZE - 0.5), 0, LUT_SIZE - 1);
    const image = ctx.createImageData(width, height);
    const data = image.data;

    for (let y = 0; y < height; y++) {
      const sy = (y + 0.5) / height;
      const baseIdx = toIdx(sy);
      for (let x = 0; x < width; x++) {
        let idx = baseIdx;
        if (moving) {
          const sx = (x + 0.5) / width;
          let ly =
            tilt === 0
              ? sy
              : 0.5 + ((y + 0.5 - height / 2) * cosT + (x + 0.5 - width / 2) * sinT) / height;
          if (curve !== 0) {
            ly += curve * 0.3 * (4 * (sx - 0.5) * (sx - 0.5) - 0.5);
          }
          if (drift) {
            ly += drift[x] + (valueNoise(sx * 4 + 3, sy * 5 + 11) - 0.5) * 2 * hand * 0.02;
          }
          idx = toIdx(ly);
        }

        const p = idx * 3;
        let r = lut[p];
        let g = lut[p + 1];
        let b = lut[p + 2];

        if (tooth > 0) {
          const amp = tooth * (0.05 + 0.145 * dark[idx]) * 255;
          const n =
            grit > 0
              ? (hash2(Math.floor(x / (1 + 3 * grit)) + 0.5, Math.floor(y / (1 + 3 * grit)) + 0.5) -
                  0.5) *
                2 *
                amp
              : (hash2(x + 0.5, y + 0.5) - 0.5) * 2 * amp;
          r += n;
          g += n;
          b += n;
        }

        const o = (y * width + x) * 4;
        data[o] = r;
        data[o + 1] = g;
        data[o + 2] = b;
        data[o + 3] = 255;
      }
    }

    ctx.putImageData(image, 0, 0);
  }

  function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  onMount(() => {
    const root = rootEl;
    const canvas = canvasEl;
    if (!root || !canvas) return;

    const offscreen = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
    });

    // Fallback to plain Canvas 2D if WebGL2 is unavailable
    if (!gl) {
      const drawFallback = () => {
        const w = Math.max(1, root.clientWidth);
        const h = Math.max(1, root.clientHeight);
        renderGradientToCanvas(canvas, w, h);
      };
      control = { rebuild: drawFallback, wake: () => {} };
      drawFallback();
      const ro = new ResizeObserver(drawFallback);
      ro.observe(root);
      return () => {
        control = undefined;
        ro.disconnect();
      };
    }

    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    for (const name of [
      'uImage',
      'uField',
      'uGrid',
      'uCover',
      'uSoftness',
      'uChroma',
      'uReveal',
      'uTime',
      'uWaveAmp',
    ]) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(uniforms.uImage, 0);
    gl.uniform1i(uniforms.uField, 1);

    const imageTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const fieldTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const pointer = { x: 0, y: 0, px: 0, py: 0, inside: false };
    const state = {
      width: 1,
      height: 1,
      cols: 0,
      rows: 0,
      sim: new Float32Array(0),
      out: new Float32Array(0),
      ripples: [] as Ripple[],
      time: 0,
      reveal: 0,
      loaded: false,
      imageAspect: 1,
      lastMove: -10,
      phantom: 1,
    };

    let raf = 0;
    let last = 0;
    let visible = true;
    let alive = true;

    const layout = () => {
      const cols = getSettings().grid;
      const rows = Math.max(1, Math.round((cols * state.height) / state.width));
      if (cols === state.cols && rows === state.rows) return;
      state.cols = cols;
      state.rows = rows;
      state.sim = new Float32Array(cols * rows * 2);
      state.out = new Float32Array(cols * rows * 2);
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, cols, rows, 0, gl.RG, gl.FLOAT, state.out);
    };

    const scramble = () => {
      const { sim, cols, rows, width, height } = state;
      const reach = Math.min(width, height) * 0.12;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const i = (row * cols + col) * 2;
          sim[i] = (hashInt(col + 1, row + 1, 11) * reach) / width;
          sim[i + 1] = (hashInt(col + 1, row + 1, 23) * reach) / height;
        }
      }
    };

    const brush = (
      s: ReturnType<typeof getSettings>,
      x: number,
      y: number,
      dx: number,
      dy: number,
      weight: number
    ) => {
      const { sim, cols, rows, width, height } = state;
      const reach = Math.max(1, s.radius * width);
      const cellWidth = width / cols;
      const cellHeight = height / rows;
      const speed = Math.hypot(dx, dy);
      const limit = (0.25 + s.strength) * 0.4 * width;
      const fromCol = Math.max(0, Math.floor((x - reach) / cellWidth));
      const toCol = Math.min(cols - 1, Math.floor((x + reach) / cellWidth));
      const fromRow = Math.max(0, Math.floor((y - reach) / cellHeight));
      const toRow = Math.min(rows - 1, Math.floor((y + reach) / cellHeight));
      for (let row = fromRow; row <= toRow; row++) {
        for (let col = fromCol; col <= toCol; col++) {
          const ox = (col + 0.5) * cellWidth - x;
          const oy = (row + 0.5) * cellHeight - y;
          const distance = Math.hypot(ox, oy);
          if (distance >= reach) continue;
          const t = 1 - (distance / reach) ** 2;
          const k = s.strength * GAIN * weight * t * t;
          let vx = dx;
          let vy = dy;
          if (s.mode !== 'drag') {
            const nx = distance > 0 ? ox / distance : 0;
            const ny = distance > 0 ? oy / distance : 0;
            vx = s.mode === 'push' ? nx * speed : -ny * speed;
            vy = s.mode === 'push' ? ny * speed : nx * speed;
          }
          const i = (row * cols + col) * 2;
          const px = sim[i] * width + vx * k;
          const py = sim[i + 1] * height + vy * k;
          const length = Math.hypot(px, py);
          const scale = length > 0 ? (limit * Math.tanh(length / limit)) / length : 0;
          sim[i] = (px * scale) / width;
          sim[i + 1] = (py * scale) / height;
        }
      }
    };

    const wander = (t: number) => [
      state.width * (0.5 + 0.34 * Math.sin(t * 0.43) + 0.08 * Math.sin(t * 1.21 + 1.7)),
      state.height * (0.5 + 0.3 * Math.sin(t * 0.61 + 0.9) + 0.08 * Math.cos(t * 1.03 + 0.4)),
    ];

    const simulate = (s: ReturnType<typeof getSettings>, dt: number) => {
      const { sim } = state;
      const decay = Math.pow(s.relaxation, dt * 60);
      let peak = 0;
      for (let i = 0; i < sim.length; i++) {
        sim[i] *= decay;
        if (Math.abs(sim[i]) < 1e-5) sim[i] = 0;
        else peak = Math.max(peak, Math.abs(sim[i]));
      }
      if (s.strength <= 0) return peak;

      const dx = pointer.x - pointer.px;
      const dy = pointer.y - pointer.py;
      pointer.px = pointer.x;
      pointer.py = pointer.y;
      if (pointer.inside && (dx || dy)) {
        state.lastMove = state.time;
        brush(s, pointer.x, pointer.y, dx, dy, 1);
        peak = Math.max(peak, 1e-3);
      }

      const drift = reduce ? 0 : s.idle;
      const resting = state.time - state.lastMove > 2.5;
      state.phantom = clamp(state.phantom + (resting ? dt : -dt * 3), 0, 1);
      if (drift > 0 && state.phantom > 0) {
        const [x, y] = wander(state.time);
        const [px, py] = wander(state.time - dt);
        brush(s, x, y, x - px, y - py, drift * 0.6 * state.phantom * state.phantom);
      }
      return peak;
    };

    const compose = (s: ReturnType<typeof getSettings>) => {
      const { sim, out, cols, rows, width, height, time } = state;
      out.set(sim);
      if (state.ripples.length) {
        const cellWidth = width / cols;
        const cellHeight = height / rows;
        const span = Math.hypot(width, height);
        const band = Math.max(cellWidth, cellHeight) * 1.2 + span * 0.03;
        const amount = width * (0.03 + s.strength * 0.3);
        state.ripples = state.ripples.filter((r) => time - r.start < RIPPLE_LIFE);
        for (const ripple of state.ripples) {
          const age = (time - ripple.start) / RIPPLE_LIFE;
          const front = age * span * 0.75;
          const fade = (1 - age) ** 2;
          for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
              const ox = (col + 0.5) * cellWidth - ripple.x;
              const oy = (row + 0.5) * cellHeight - ripple.y;
              const distance = Math.hypot(ox, oy);
              const wave = Math.exp(-(((distance - front) / band) ** 2)) * fade;
              if (wave < 0.002 || distance === 0) continue;
              const i = (row * cols + col) * 2;
              out[i] += (ox / distance) * ((wave * amount) / width);
              out[i + 1] += (oy / distance) * ((wave * amount) / height);
            }
          }
        }
      }
    };

    const render = () => {
      const { width, height } = state;
      const aspect = width / height;
      const cover =
        aspect > state.imageAspect ? [1, state.imageAspect / aspect] : [aspect / state.imageAspect, 1];
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, state.cols, state.rows, gl.RG, gl.FLOAT, state.out);
      const s = getSettings();
      gl.uniform2f(uniforms.uGrid, state.cols, state.rows);
      gl.uniform2f(uniforms.uCover, cover[0], cover[1]);
      gl.uniform1f(uniforms.uSoftness, s.softness);
      gl.uniform1f(uniforms.uChroma, s.chroma);
      gl.uniform1f(uniforms.uReveal, state.reveal);
      gl.uniform1f(uniforms.uTime, state.time);
      gl.uniform1f(uniforms.uWaveAmp, reduce ? 0 : s.waveAmount);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const frame = (now: number) => {
      raf = 0;
      if (!alive || !visible) return;
      const s = getSettings();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      state.time += dt;
      layout();
      if (state.loaded) state.reveal = reduce ? 1 : Math.min(1, state.reveal + dt / 0.6);
      const peak = simulate(s, dt);
      compose(s);
      render();
      const busy =
        peak > 0 ||
        state.ripples.length > 0 ||
        ((s.idle > 0 || s.waveAmount > 0) && !reduce) ||
        state.reveal < 1;
      if (busy) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    const wake = () => {
      if (raf || !alive || !visible) return;
      raf = requestAnimationFrame(frame);
    };

    const rebuild = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const scale = Math.min(1, 1400 / Math.max(1, state.width * dpr, state.height * dpr));
      const texW = Math.max(1, Math.round(state.width * dpr * scale));
      const texH = Math.max(1, Math.round(state.height * dpr * scale));
      renderGradientToCanvas(offscreen, texW, texH);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, offscreen);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      state.imageAspect = texW / Math.max(1, texH);
      layout();
      if (!state.loaded) {
        if (getSettings().intro && !reduce) scramble();
        state.loaded = true;
      }
      wake();
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      if (inside && !pointer.inside) {
        pointer.px = x;
        pointer.py = y;
      }
      pointer.x = x;
      pointer.y = y;
      pointer.inside = inside;
      if (inside) wake();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!getSettings().clickRipple || reduce) return;
      const rect = root.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      state.ripples.push({ x, y, start: state.time });
      if (state.ripples.length > 4) state.ripples.shift();
      wake();
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.width = Math.max(1, root.clientWidth);
      state.height = Math.max(1, root.clientHeight);
      canvas.width = Math.round(state.width * dpr);
      canvas.height = Math.round(state.height * dpr);
      rebuild();
      compose(getSettings());
      render();
      wake();
    };

    control = { rebuild, wake };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    const visibility = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) {
        last = 0;
        wake();
      }
    });
    visibility.observe(root);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    resize();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      control = undefined;
      resizeObserver.disconnect();
      visibility.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      gl.deleteTexture(imageTexture);
      gl.deleteTexture(fieldTexture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    };
  });

  $effect(() => {
    void stops;
    void divs;
    void params;
    control?.rebuild();
  });

  $effect(() => {
    void grid;
    void gridSize;
    void radius;
    void influenceRadius;
    void strength;
    void pushInfluence;
    void relaxation;
    void mode;
    void softness;
    void chroma;
    void idle;
    void clickRipple;
    void intro;
    void waveAmount;
    control?.wake();
  });
</script>

<div bind:this={rootEl} class={['gradient-bg', className]} aria-hidden="true">
  <canvas bind:this={canvasEl} class="gradient-bg__canvas"></canvas>
</div>

<style>
  .gradient-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    pointer-events: none;
  }

  .gradient-bg__canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
</style>
