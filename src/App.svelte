<script lang="ts">
  import { onMount } from 'svelte';
  import { Terminal } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import '@xterm/xterm/css/xterm.css';

  const PROMPT = '\x1b[32m$ \x1b[0m';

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

    let currentInput = '';
    let cursorPos = 0;
    const history: string[] = [];
    let historyIndex = -1;
    let draftInput = '';

    function renderLine() {
      const moveBack = currentInput.length - cursorPos;
      terminal.write(`\r\x1b[2K${PROMPT}${currentInput}`);
      if (moveBack > 0) {
        terminal.write(`\x1b[${moveBack}D`);
      }
    }

    function writePrompt() {
      terminal.write(PROMPT);
    }

    function submitLine() {
      terminal.write('\r\n');
      if (currentInput.trim().length > 0) {
        history.push(currentInput);
      }
      historyIndex = -1;
      draftInput = '';
      currentInput = '';
      cursorPos = 0;
      writePrompt();
    }

    function handleInsert(text: string) {
      if (!text) return;
      currentInput = currentInput.slice(0, cursorPos) + text + currentInput.slice(cursorPos);
      cursorPos += text.length;
      renderLine();
    }

    const dataDisposable = terminal.onData((data) => {
      switch (data) {
        case '\r': // Enter
          submitLine();
          return;
        case '\x7f': // Backspace
        case '\b':
          if (cursorPos > 0) {
            currentInput = currentInput.slice(0, cursorPos - 1) + currentInput.slice(cursorPos);
            cursorPos -= 1;
            renderLine();
          }
          return;
        case '\x1b[3~': // Delete
          if (cursorPos < currentInput.length) {
            currentInput = currentInput.slice(0, cursorPos) + currentInput.slice(cursorPos + 1);
            renderLine();
          }
          return;
        case '\x1b[D': // Left
          if (cursorPos > 0) {
            cursorPos -= 1;
            terminal.write('\x1b[D');
          }
          return;
        case '\x1b[C': // Right
          if (cursorPos < currentInput.length) {
            cursorPos += 1;
            terminal.write('\x1b[C');
          }
          return;
        case '\x1b[H': // Home
        case '\x01': // Ctrl+A
          cursorPos = 0;
          renderLine();
          return;
        case '\x1b[F': // End
        case '\x05': // Ctrl+E
          cursorPos = currentInput.length;
          renderLine();
          return;
        case '\x1b[A': // Up
          if (history.length === 0) return;
          if (historyIndex === -1) {
            draftInput = currentInput;
            historyIndex = history.length - 1;
          } else if (historyIndex > 0) {
            historyIndex -= 1;
          }
          currentInput = history[historyIndex];
          cursorPos = currentInput.length;
          renderLine();
          return;
        case '\x1b[B': // Down
          if (historyIndex === -1) return;
          if (historyIndex < history.length - 1) {
            historyIndex += 1;
            currentInput = history[historyIndex];
          } else {
            historyIndex = -1;
            currentInput = draftInput;
          }
          cursorPos = currentInput.length;
          renderLine();
          return;
        case '\x0c': // Ctrl+L
          terminal.clear();
          renderLine();
          return;
        case '\x03': // Ctrl+C
          terminal.write('^C\r\n');
          historyIndex = -1;
          draftInput = '';
          currentInput = '';
          cursorPos = 0;
          writePrompt();
          return;
        case '\x15': // Ctrl+U
          if (cursorPos > 0) {
            currentInput = currentInput.slice(cursorPos);
            cursorPos = 0;
            renderLine();
          }
          return;
        case '\x0b': // Ctrl+K
          if (cursorPos < currentInput.length) {
            currentInput = currentInput.slice(0, cursorPos);
            renderLine();
          }
          return;
      }

      // Ignore unhandled escape sequences
      if (data.startsWith('\x1b')) return;

      // Handle printable text (including pasted multi-line input)
      const normalized = data.replace(/\r\n|\n/g, '\r');
      const parts = normalized.split('\r');
      for (let i = 0; i < parts.length; i++) {
        const printable = parts[i].replace(/[\x00-\x1f\x7f]/g, '');
        if (printable.length > 0) {
          handleInsert(printable);
        }
        if (i < parts.length - 1) {
          submitLine();
        }
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      fitAddon.fit();
    });
    resizeObserver.observe(containerEl);

    writePrompt();

    return () => {
      resizeObserver.disconnect();
      dataDisposable.dispose();
      terminal.dispose();
    };
  });
</script>

<main class="terminal-container" bind:this={containerEl}></main>

<style>
  .terminal-container {
    width: 100%;
    height: 100%;
    padding: 16px 20px;
    background: var(--bg);
    overflow: hidden;
  }

  .terminal-container :global(.xterm) {
    height: 100%;
  }

  .terminal-container :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
</style>
