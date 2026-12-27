import {
  createKernel,
  checkSupport,
  opfsAvailable,
  opfsBlocker,
  type BootProgress,
  type ExecOptions,
  type ExecResult,
  type ExitResult,
  type KernelHandle,
} from 'unkernel/web';

export const DEFAULT_DEBIAN_DISTRO_URL = '/distros/debian.erofs';

export interface BootOptions {
  distroUrl?: string;
  cols: number;
  rows: number;
  onOutput: (bytes: Uint8Array) => void;
  onStatus?: (message: string) => void;
  signal?: AbortSignal;
}

export interface KernelSession {
  readonly exited: Promise<ExitResult>;
  write(data: string | Uint8Array): void;
  resize(cols: number, rows: number): void;
  stop(): Promise<ExitResult>;
  exec(
    file: string,
    args?: readonly string[],
    opts?: ExecOptions & { encoding?: 'utf8' }
  ): Promise<ExecResult<string>>;
  exec(
    file: string,
    args: readonly string[] | undefined,
    opts: ExecOptions & { encoding: 'buffer' }
  ): Promise<ExecResult<Uint8Array>>;
}

function formatProgress(progress: BootProgress): string | null {
  switch (progress.stage) {
    case 'worker':
      return progress.jspi
        ? 'Starting worker (JSPI enabled)...'
        : 'Starting worker...';
    case 'compile':
      return 'Compiling kernel WebAssembly module...';
    case 'compiled':
      return `Kernel compiled in ${progress.ms} ms`;
    case 'instantiate':
      return 'Instantiating kernel...';
    case 'start':
      return 'Booting Debian Linux...';
    default:
      return null;
  }
}

function resolveWispUrl(): string | undefined {
  if (import.meta.env.VITE_WISP_URL) {
    return import.meta.env.VITE_WISP_URL;
  }
  if (typeof window === 'undefined') {
    return undefined;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/wisp/`;
}

export async function bootKernel(options: BootOptions): Promise<KernelSession> {
  const support = await checkSupport();
  if (!support.ok) {
    const details = support.problems.length
      ? support.problems.join('; ')
      : 'missing required browser features';
    throw new Error(`Browser cannot run unkernel: ${details}`);
  }

  const distroUrl =
    options.distroUrl ?? (import.meta.env.VITE_DISTRO_URL || DEFAULT_DEBIAN_DISTRO_URL);

  if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
    options.onStatus?.(
      'Warning: page is not cross-origin isolated (SharedArrayBuffer disabled). Performance and worker features may be limited.'
    );
  }

  const opfsIssue = opfsBlocker();
  const useOpfs = !opfsIssue && (await opfsAvailable());
  if (!useOpfs) {
    options.onStatus?.(
      `Warning: OPFS unavailable (${opfsIssue ?? 'browser denied OPFS access'}). Booting without persistent data disk.`
    );
  }

  const wispUrl = resolveWispUrl();
  if (wispUrl) {
    options.onStatus?.(`Networking enabled via Wisp (${wispUrl})`);
  }

  options.onStatus?.(`Loading Debian Linux from ${distroUrl}...`);

  const handle: KernelHandle = await createKernel({
    distro: distroUrl,
    worker: true,
    net: wispUrl
      ? {
          kind: 'net',
          backend: {
            kind: 'wisp',
            servers: wispUrl,
          },
        }
      : undefined,
    disks: useOpfs
      ? [
          {
            kind: 'data',
            template: 'bundled',
            backend: 'opfs',
          },
        ]
      : undefined,
    consoleSize: {
      cols: options.cols,
      rows: options.rows,
    },
    onOutput: options.onOutput,
    onProgress: (progress) => {
      const message = formatProgress(progress);
      if (message) options.onStatus?.(message);
    },
    signal: options.signal,
  });

  return {
    exited: handle.exited,
    write(data) {
      handle.write(data);
    },
    resize(cols, rows) {
      handle.resize(cols, rows);
    },
    stop() {
      return handle.stop();
    },
    exec(
      file: string,
      args?: readonly string[],
      opts?: ExecOptions
    ): Promise<ExecResult<any>> {
      if (opts?.encoding === 'buffer') {
        return handle.exec(file, args, { ...opts, encoding: 'buffer' });
      }
      return handle.exec(file, args, opts as ExecOptions & { encoding?: 'utf8' });
    },
  };
}
