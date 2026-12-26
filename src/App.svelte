<script lang="ts">
  interface Line {
    id: number;
    text: string;
    isPrompt: boolean;
  }

  let lines = $state<Line[]>([]);
  let currentInput = $state('');
  let cursorPos = $state(0);
  let history = $state<string[]>([]);
  let historyIndex = $state(-1);
  let draftInput = $state('');
  let nextId = 1;

  let terminalEl: HTMLElement | undefined;
  let inputEl: HTMLInputElement | undefined;

  const PROMPT = '$ ';

  function focusInput() {
    inputEl?.focus();
  }

  function syncCursor() {
    if (inputEl) {
      cursorPos = inputEl.selectionStart ?? currentInput.length;
    }
  }

  function submitLine() {
    const submitted = currentInput;
    lines = [...lines, { id: nextId++, text: submitted, isPrompt: true }];

    if (submitted.trim().length > 0) {
      history = [...history, submitted];
    }

    historyIndex = -1;
    draftInput = '';
    currentInput = '';
    cursorPos = 0;

    if (inputEl) {
      inputEl.value = '';
      inputEl.setSelectionRange(0, 0);
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitLine();
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      lines = [];
      return;
    }

    if (event.key === 'ArrowUp') {
      if (history.length === 0) return;
      event.preventDefault();
      if (historyIndex === -1) {
        draftInput = currentInput;
        historyIndex = history.length - 1;
      } else if (historyIndex > 0) {
        historyIndex -= 1;
      }
      currentInput = history[historyIndex];
      cursorPos = currentInput.length;
      queueMicrotask(() => {
        inputEl?.setSelectionRange(cursorPos, cursorPos);
      });
      return;
    }

    if (event.key === 'ArrowDown') {
      if (historyIndex === -1) return;
      event.preventDefault();
      if (historyIndex < history.length - 1) {
        historyIndex += 1;
        currentInput = history[historyIndex];
      } else {
        historyIndex = -1;
        currentInput = draftInput;
      }
      cursorPos = currentInput.length;
      queueMicrotask(() => {
        inputEl?.setSelectionRange(cursorPos, cursorPos);
      });
    }
  }

  function handleInput() {
    syncCursor();
  }

  $effect(() => {
    lines.length;
    currentInput;
    if (terminalEl) {
      terminalEl.scrollTop = terminalEl.scrollHeight;
    }
  });

  $effect(() => {
    focusInput();
  });

  let beforeCursor = $derived(currentInput.slice(0, cursorPos));
  let cursorChar = $derived(currentInput[cursorPos] ?? ' ');
  let afterCursor = $derived(currentInput.slice(cursorPos + 1));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<main class="terminal" bind:this={terminalEl} onclick={focusInput}>
  {#each lines as line (line.id)}
    <div class="line">
      {#if line.isPrompt}
        <span class="prompt">{PROMPT}</span>
      {/if}<span class="text">{line.text}</span>
    </div>
  {/each}

  <div class="line active-line">
    <span class="prompt">{PROMPT}</span><span class="text">{beforeCursor}</span><span class="cursor"
      >{cursorChar}</span
    ><span class="text">{afterCursor}</span>
  </div>

  <input
    bind:this={inputEl}
    bind:value={currentInput}
    class="hidden-input"
    type="text"
    autocomplete="off"
    autocapitalize="off"
    autocorrect="off"
    spellcheck="false"
    aria-label="Terminal input"
    onkeydown={handleKeydown}
    oninput={handleInput}
    onkeyup={syncCursor}
    onclick={syncCursor}
    onselect={syncCursor}
  />
</main>

<style>
  .terminal {
    width: 100%;
    height: 100%;
    padding: 16px 20px;
    overflow-y: auto;
    cursor: text;
    background: var(--bg);
    color: var(--fg);
    user-select: text;
  }

  .line {
    white-space: pre-wrap;
    word-break: break-all;
    min-height: 1.5em;
  }

  .prompt {
    color: var(--prompt);
    user-select: none;
  }

  .cursor {
    display: inline-block;
    background: var(--cursor);
    color: var(--bg);
    min-width: 1ch;
    animation: blink 1s step-end infinite;
  }

  .terminal:not(:focus-within) .cursor {
    background: transparent;
    color: var(--fg);
    outline: 1px solid var(--muted);
    animation: none;
  }

  .hidden-input {
    position: fixed;
    top: -100px;
    left: -100px;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  @keyframes blink {
    0%,
    49% {
      opacity: 1;
    }
    50%,
    100% {
      opacity: 0;
    }
  }
</style>
