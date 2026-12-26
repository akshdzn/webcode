import {
  createKernel,
  checkSupport,
  opfsAvailable,
  opfsBlocker,
  type BootProgress,
  type ExitResult,
  type KernelHandle,
} from 'unkernel/web';

export const DEFAULT_ALPINE_DISTRO_URL = '/distros/alpine.erofs';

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
      return 'Booting Alpine Linux...';
    default:
      return null;
  }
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
    options.distroUrl ?? (import.meta.env.VITE_DISTRO_URL || DEFAULT_ALPINE_DISTRO_URL);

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

  options.onStatus?.(`Loading Alpine Linux from ${distroUrl}...`);

  const handle: KernelHandle = await createKernel({
    distro: distroUrl,
    worker: true,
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
  };
}
