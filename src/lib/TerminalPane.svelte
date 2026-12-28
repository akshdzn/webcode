<script lang="ts">
  import { onMount } from 'svelte';
  import AltArrowUpIcon from '@solar-icons/svelte/bold/alt-arrow-up';
  import AltArrowDownIcon from '@solar-icons/svelte/bold/alt-arrow-down';
  import CloseCircleIcon from '@solar-icons/svelte/bold/close-circle';
  import { Terminal } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import '@xterm/xterm/css/xterm.css';
  import GradientBg from './GradientBg.svelte';
  import { bootKernel, type KernelSession } from '../kernel';

  interface Props {
    visible: boolean;
    maximized: boolean;
    embedded?: boolean;
    onToggleMaximize: () => void;
    onClose: () => void;
    onSessionReady: (session: KernelSession) => void;
    onStatusChange: (status: 'booting' | 'ready' | 'exited' | 'error') => void;
  }

  let {
    visible,
    maximized,
    embedded = false,
    onToggleMaximize,
    onClose,
    onSessionReady,
    onStatusChange,
  }: Props = $props();

  let containerEl: HTMLElement | undefined;
  let fitAddon: FitAddon | undefined;
  let terminal: Terminal | undefined;
  let session: KernelSession | undefined;

  const HOME_THEME = {
    background: 'rgba(0, 0, 0, 0)',
    foreground: '#090909',
    cursor: '#090909',
    cursorAccent: '#FEF0FF',
    black: '#090909',
    brightBlack: '#1f2430',
    green: '#0b5d1e',
    red: '#9b0030',
    blue: '#0a3a8a',
  };

  const IDE_THEME = {
    background: 'rgba(0, 0, 0, 0)',
    foreground: '#e6edf3',
    cursor: '#e6edf3',
    cursorAccent: '#161616',
    green: '#5dba00',
  };

  export function focus() {
    terminal?.focus();
  }

  $effect(() => {
    const _v = visible;
    const _e = embedded;
    const _m = maximized;
    if (terminal) {
      terminal.options.theme = _e ? HOME_THEME : IDE_THEME;
    }
    if (_v || _e) {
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

    let disposed = false;

    const term = new Terminal({
      allowTransparency: true,
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily:
        "'Geist Mono', ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
      fontSize: 13,
      lineHeight: 1.4,
      theme: embedded ? HOME_THEME : IDE_THEME,
    });
    terminal = term;

    const addon = new FitAddon();
    fitAddon = addon;
    term.loadAddon(addon);
    term.open(containerEl);
    addon.fit();

    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (!disposed) {
          addon.fit();
          session?.resize(term.cols, term.rows);
        }
      });
    }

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

<section class={['terminal-pane', { hidden: !visible && !embedded, embedded }]} aria-label="Terminal">
  {#if embedded}
    <GradientBg gridSize={8} pushInfluence={0.1} influenceRadius={0.1} />
  {:else}
    <div class="terminal-header">
      <span class="terminal-title">Terminal</span>
      <div class="terminal-actions">
        <button
          class="panel-btn"
          onclick={onToggleMaximize}
          title={maximized ? 'Restore terminal size' : 'Maximize terminal'}
          aria-label={maximized ? 'Restore terminal size' : 'Maximize terminal'}
        >
          {#if maximized}
            <AltArrowDownIcon size={14} color="currentColor" />
          {:else}
            <AltArrowUpIcon size={14} color="currentColor" />
          {/if}
        </button>
        <button class="panel-btn" onclick={onClose} title="Hide terminal (Ctrl+`)" aria-label="Hide terminal">
          <CloseCircleIcon size={14} color="currentColor" />
        </button>
      </div>
    </div>
  {/if}
  <div class="terminal-body">
    <div class="terminal-mount" bind:this={containerEl}></div>
  </div>
</section>

<style>
  .terminal-pane {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: #ffffff0d;
    border-radius: 16px;
    overflow: hidden;
  }

  .terminal-pane.hidden {
    opacity: 0;
    pointer-events: none;
  }

  .terminal-pane.embedded {
    position: relative;
    background: transparent;
    border-radius: 0;
  }

  .terminal-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    padding: 8px 10px 10px;
    display: flex;
    overflow: hidden;
  }

  .terminal-pane.embedded .terminal-body {
    position: relative;
    z-index: 1;
    padding: 16px;
  }

  .terminal-header {
    height: 22px;
    padding: 0 8px 0 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }

  .terminal-title {
    font-family: 'Allo', var(--font-ui);
    font-size: 10px;
    font-weight: 400;
    line-height: 1;
    color: #ffffff;
  }

  .terminal-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  .terminal-header:hover .terminal-actions,
  .terminal-header:focus-within .terminal-actions {
    opacity: 1;
  }

  .panel-btn {
    width: 18px;
    height: 18px;
    border-radius: 6px;
    color: rgba(255, 255, 255, 0.55);
    font-size: 13px;
    display: grid;
    place-items: center;
  }

  .panel-btn:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
  }

  .terminal-mount {
    flex: 1;
    min-height: 0;
    min-width: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
  }

  .terminal-mount :global(.xterm),
  .terminal-mount :global(.xterm-viewport),
  .terminal-mount :global(.xterm-screen) {
    background-color: transparent !important;
  }

  .terminal-mount :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
</style>
