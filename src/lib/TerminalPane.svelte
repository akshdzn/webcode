<script lang="ts">
  import { onMount } from 'svelte';
  import { Terminal } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import '@xterm/xterm/css/xterm.css';
  import { bootKernel, type KernelSession } from '../kernel';

  interface Props {
    visible: boolean;
    maximized: boolean;
    onToggleMaximize: () => void;
    onClose: () => void;
    onSessionReady: (session: KernelSession) => void;
    onStatusChange: (status: 'booting' | 'ready' | 'exited' | 'error') => void;
  }

  let {
    visible,
    maximized,
    onToggleMaximize,
    onClose,
    onSessionReady,
    onStatusChange,
  }: Props = $props();

  let containerEl: HTMLElement | undefined;
  let fitAddon: FitAddon | undefined;
  let terminal: Terminal | undefined;
  let session: KernelSession | undefined;

  export function focus() {
    terminal?.focus();
  }

  $effect(() => {
    if (visible) {
      requestAnimationFrame(() => {
        fitAddon?.fit();
        if (terminal && session) {
          session.resize(terminal.cols, terminal.rows);
        }
      });
    }
  });

  onMount(() => {
    if (!containerEl) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily:
        "ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
      fontSize: 13,
      lineHeight: 1.4,
      theme: {
        background: '#0c0e11',
        foreground: '#e6edf3',
        cursor: '#e6edf3',
        cursorAccent: '#0c0e11',
        green: '#3fb950',
      },
    });
    terminal = term;

    const addon = new FitAddon();
    fitAddon = addon;
    term.loadAddon(addon);
    term.open(containerEl);
    addon.fit();

    let disposed = false;
    const abortController = new AbortController();

    const dataDisposable = term.onData((data) => {
      session?.write(data);
    });

    const resizeObserver = new ResizeObserver(() => {
      if (containerEl && containerEl.clientHeight > 0 && containerEl.clientWidth > 0) {
        addon.fit();
        session?.resize(term.cols, term.rows);
      }
    });
    resizeObserver.observe(containerEl);

    const writeStatus = (message: string) => {
      if (!disposed) {
        term.writeln(`\x1b[90m[unkernel] ${message}\x1b[0m`);
      }
    };

    onStatusChange('booting');

    void (async () => {
      try {
        const vm = await bootKernel({
          cols: term.cols || 80,
          rows: term.rows || 24,
          onOutput(bytes) {
            if (!disposed) {
              term.write(bytes);
            }
          },
          onStatus: writeStatus,
          signal: abortController.signal,
        });

        if (disposed) {
          void vm.stop();
          return;
        }

        session = vm;
        vm.resize(term.cols || 80, term.rows || 24);
        onStatusChange('ready');
        onSessionReady(vm);

        const result = await vm.exited;
        if (!disposed) {
          term.writeln(
            `\r\n\x1b[90m[unkernel] exited (${result.kind}, code ${result.code}${result.reason ? `: ${result.reason}` : ''})\x1b[0m`
          );
          session = undefined;
          onStatusChange('exited');
        }
      } catch (err) {
        if (disposed) return;
        const message = err instanceof Error ? err.message : String(err);
        term.writeln(`\r\n\x1b[31m[unkernel] failed to boot: ${message}\x1b[0m`);
        onStatusChange('error');
      }
    })();

    return () => {
      disposed = true;
      abortController.abort();
      resizeObserver.disconnect();
      dataDisposable.dispose();
      const active = session;
      session = undefined;
      if (active) {
        void active.stop();
      }
      term.dispose();
      terminal = undefined;
      fitAddon = undefined;
    };
  });
</script>

<section class={['terminal-pane', { hidden: !visible }]} aria-label="Terminal">
  <div class="terminal-header">
    <span class="terminal-title">TERMINAL</span>
    <div class="terminal-actions">
      <button
        class="panel-btn"
        onclick={onToggleMaximize}
        title={maximized ? 'Restore terminal size' : 'Maximize terminal'}
        aria-label={maximized ? 'Restore terminal size' : 'Maximize terminal'}
      >
        {maximized ? '⌄' : '⌃'}
      </button>
      <button class="panel-btn" onclick={onClose} title="Hide terminal (Ctrl+`)" aria-label="Hide terminal">
        ×
      </button>
    </div>
  </div>
  <div class="terminal-mount" bind:this={containerEl}></div>
</section>

<style>
  .terminal-pane {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    overflow: hidden;
  }

  .terminal-pane.hidden {
    display: none;
  }

  .terminal-header {
    height: 28px;
    padding: 0 10px 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--border);
    background: var(--sidebar-bg);
    flex-shrink: 0;
  }

  .terminal-title {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--fg);
    border-bottom: 1px solid var(--accent);
    line-height: 26px;
  }

  .terminal-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .panel-btn {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    color: var(--muted);
    font-size: 14px;
    display: grid;
    place-items: center;
  }

  .panel-btn:hover {
    background: var(--hover);
    color: var(--fg);
  }

  .terminal-mount {
    flex: 1;
    padding: 6px 10px;
    overflow: hidden;
  }

  .terminal-mount :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
</style>
