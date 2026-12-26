<script lang="ts">
  import { onMount } from 'svelte';
  import { Terminal } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import '@xterm/xterm/css/xterm.css';
  import { bootKernel, type KernelSession } from './kernel';

  let containerEl: HTMLElement | undefined;

  onMount(() => {
    if (!containerEl) return;

    const terminal = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily:
        "ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
      fontSize: 14,
      lineHeight: 1.5,
      theme: {
        background: '#0c0e11',
        foreground: '#e6edf3',
        cursor: '#e6edf3',
        cursorAccent: '#0c0e11',
        green: '#3fb950',
      },
    });

    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(containerEl);
    fitAddon.fit();
    terminal.focus();

    let session: KernelSession | undefined;
    let disposed = false;
    const abortController = new AbortController();

    const dataDisposable = terminal.onData((data) => {
      session?.write(data);
    });

    const resizeObserver = new ResizeObserver(() => {
      fitAddon.fit();
      session?.resize(terminal.cols, terminal.rows);
    });
    resizeObserver.observe(containerEl);

    const writeStatus = (message: string) => {
      if (!disposed) {
        terminal.writeln(`\x1b[90m[unkernel] ${message}\x1b[0m`);
      }
    };

    void (async () => {
      try {
        const vm = await bootKernel({
          cols: terminal.cols,
          rows: terminal.rows,
          onOutput(bytes) {
            if (!disposed) {
              terminal.write(bytes);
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
        vm.resize(terminal.cols, terminal.rows);

        const result = await vm.exited;
        if (!disposed) {
          terminal.writeln(
            `\r\n\x1b[90m[unkernel] exited (${result.kind}, code ${result.code}${result.reason ? `: ${result.reason}` : ''})\x1b[0m`
          );
          session = undefined;
        }
      } catch (err) {
        if (disposed) return;
        const message = err instanceof Error ? err.message : String(err);
        terminal.writeln(`\r\n\x1b[31m[unkernel] failed to boot: ${message}\x1b[0m`);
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
      terminal.dispose();
    };
  });
</script>

<main class="terminal-wrapper">
  <div class="terminal-mount" bind:this={containerEl}></div>
</main>

<style>
  .terminal-wrapper {
    width: 100%;
    height: 100%;
    padding: 16px 20px;
    background: var(--bg);
    overflow: hidden;
  }

  .terminal-mount {
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  .terminal-mount :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
</style>
