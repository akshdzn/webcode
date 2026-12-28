<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { baseName, relativeTo } from '../fs';
  import FileIcon from '@solar-icons/svelte/bold-duotone/file';
  import { getFileDevicon } from './fileIcons';
  import { ensureMonacoSetup, languageFromPath, monaco, THEME_NAME } from './monaco';
  import { getRunnerForPath } from './runner';

  export interface EditorTab {
    path: string;
    content: string;
    savedContent: string;
    dirty: boolean;
    saving: boolean;
    loading: boolean;
    error: string | null;
    binary: boolean;
    tooLarge: boolean;
    size: number;
  }

  interface Props {
    tabs: EditorTab[];
    activePath: string | null;
    projectRoot: string;
    canRun: boolean;
    onSelectTab: (path: string) => void;
    onCloseTab: (path: string) => void;
    onContentChange: (path: string, content: string) => void;
    onSave: (path: string) => void;
    onRun: (path: string) => void;
    onCursorChange: (line: number, col: number, language: string) => void;
  }

  let {
    tabs,
    activePath,
    projectRoot,
    canRun,
    onSelectTab,
    onCloseTab,
    onContentChange,
    onSave,
    onRun,
    onCursorChange,
  }: Props = $props();

  let editorHost: HTMLElement | undefined = $state();
  let editor: monaco.editor.IStandaloneCodeEditor | undefined;
  const models = new Map<string, monaco.editor.ITextModel>();
  const viewStates = new Map<string, monaco.editor.ICodeEditorViewState | null>();
  let currentModelPath: string | null = null;
  let suppressChange = false;

  const activeTab = $derived(tabs.find((t) => t.path === activePath) ?? null);
  const showMonaco = $derived(
    Boolean(activeTab && !activeTab.loading && !activeTab.error && !activeTab.binary && !activeTab.tooLarge)
  );
  const activeRunner = $derived(activeTab ? getRunnerForPath(activeTab.path) : null);

  function getOrCreateModel(tab: EditorTab): monaco.editor.ITextModel {
    let model = models.get(tab.path);
    if (!model) {
      const lang = languageFromPath(tab.path);
      model = monaco.editor.createModel(tab.content, lang, monaco.Uri.file(tab.path));
      model.onDidChangeContent(() => {
        if (suppressChange) return;
        const val = model!.getValue();
        onContentChange(tab.path, val);
      });
      models.set(tab.path, model);
    }
    return model;
  }

  function syncActiveModel() {
    if (!editor) return;

    // Dispose models for closed tabs.
    const openPaths = new Set(tabs.map((t) => t.path));
    for (const [p, model] of models) {
      if (!openPaths.has(p)) {
        if (currentModelPath === p) {
          editor.setModel(null);
          currentModelPath = null;
        }
        model.dispose();
        models.delete(p);
        viewStates.delete(p);
      }
    }

    if (!activeTab || activeTab.loading || activeTab.error || activeTab.binary || activeTab.tooLarge) {
      if (currentModelPath && editor.getModel()) {
        viewStates.set(currentModelPath, editor.saveViewState());
      }
      return;
    }

    const nextModel = getOrCreateModel(activeTab);

    if (currentModelPath !== activeTab.path) {
      if (currentModelPath && editor.getModel()) {
        viewStates.set(currentModelPath, editor.saveViewState());
      }
      suppressChange = true;
      if (nextModel.getValue() !== activeTab.content) {
        nextModel.setValue(activeTab.content);
      }
      editor.setModel(nextModel);
      const savedState = viewStates.get(activeTab.path);
      if (savedState) editor.restoreViewState(savedState);
      suppressChange = false;
      currentModelPath = activeTab.path;
      editor.layout();
    }

    const pos = editor.getPosition();
    onCursorChange(pos?.lineNumber ?? 1, pos?.column ?? 1, nextModel.getLanguageId());
  }

  onMount(() => {
    ensureMonacoSetup();
    if (!editorHost) return;

    editor = monaco.editor.create(editorHost, {
      theme: THEME_NAME,
      automaticLayout: true,
      fontFamily:
        "'Geist Mono', ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
      fontSize: 13,
      lineHeight: 21,
      tabSize: 2,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
      padding: { top: 8, bottom: 8 },
      quickSuggestions: true,
      suggestOnTriggerCharacters: true,
      snippetSuggestions: 'top',
      wordBasedSuggestions: 'currentDocument',
      tabCompletion: 'on',
      acceptSuggestionOnEnter: 'on',
      autoClosingBrackets: 'always',
      autoClosingQuotes: 'always',
      cursorSmoothCaretAnimation: 'on',
      cursorBlinking: 'smooth',
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (currentModelPath) onSave(currentModelPath);
    });

    editor.onDidChangeCursorPosition((e: monaco.editor.ICursorPositionChangedEvent) => {
      const lang = editor?.getModel()?.getLanguageId() ?? 'plaintext';
      onCursorChange(e.position.lineNumber, e.position.column, lang);
    });

    syncActiveModel();
  });

  $effect(() => {
    // Track tab list, active path, and active tab flags so model stays synchronized.
    void tabs.length;
    void activeTab?.path;
    void activeTab?.loading;
    void activeTab?.error;
    void activeTab?.binary;
    void activeTab?.tooLarge;
    syncActiveModel();
  });

  onDestroy(() => {
    for (const model of models.values()) {
      model.dispose();
    }
    models.clear();
    viewStates.clear();
    editor?.dispose();
    editor = undefined;
  });
</script>

<section class="editor-pane" aria-label="Editor">
  {#if tabs.length > 0}
    <div class="tab-bar" role="tablist">
      {#each tabs as tab (tab.path)}
        {const isActive = $derived(tab.path === activePath)}
        {const deviconClass = $derived(getFileDevicon(baseName(tab.path)))}
        <div class={['tab', { active: isActive }]} role="tab" aria-selected={isActive}>
          <button class="tab-label" onclick={() => onSelectTab(tab.path)} title={tab.path}>
            {#if deviconClass}
              <i class={`tab-devicon ${deviconClass}`} aria-hidden="true"></i>
            {:else}
              <span class="tab-file-icon" aria-hidden="true">
                <FileIcon size={13} color="currentColor" />
              </span>
            {/if}
            <span class="tab-name">{baseName(tab.path)}</span>
            {#if tab.dirty}
              <span class="dirty-dot" title="Unsaved changes">●</span>
            {/if}
          </button>
          <button
            class="tab-close"
            onclick={() => onCloseTab(tab.path)}
            title="Close tab"
            aria-label={`Close ${baseName(tab.path)}`}
          >
            ×
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if activeTab}
    <div class="breadcrumb-bar">
      <span class="breadcrumb-path">{relativeTo(projectRoot, activeTab.path) || activeTab.path}</span>
      <div class="breadcrumb-actions">
        {#if activeTab.saving}
          <span class="save-state">Saving...</span>
        {:else if activeTab.dirty}
          <span class="save-state dirty">Modified</span>
        {:else if !activeTab.loading && !activeTab.error && !activeTab.binary && !activeTab.tooLarge}
          <span class="save-state">Saved</span>
        {/if}
        <button
          class="save-btn"
          onclick={() => onSave(activeTab.path)}
          disabled={!activeTab.dirty || activeTab.saving || activeTab.loading || activeTab.binary || activeTab.tooLarge}
        >
          Save
        </button>
        {#if activeRunner && showMonaco}
          <button
            class="run-btn"
            onclick={() => onRun(activeTab.path)}
            disabled={!canRun || activeTab.saving}
            title={`Run ${activeRunner.label} file (F5)`}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M4 2.75a.75.75 0 0 1 1.15-.63l8.5 5.25a.75.75 0 0 1 0 1.26l-8.5 5.25A.75.75 0 0 1 4 13.25V2.75Z" />
            </svg>
            Run
          </button>
        {/if}
      </div>
    </div>
  {/if}

  <div class="editor-body">
    <div class={['monaco-host', { hidden: !showMonaco }]} bind:this={editorHost}></div>

    {#if !activeTab}
      <div class="empty-state">
        <div class="empty-title">Open a file from the Explorer</div>
        <div class="shortcuts">
          <span><kbd>Ctrl+S</kbd> Save file</span>
          <span><kbd>Ctrl+B</kbd> Toggle Explorer</span>
          <span><kbd>Ctrl+`</kbd> Toggle Terminal</span>
          <span><kbd>Ctrl+W</kbd> Close tab</span>
        </div>
      </div>
    {:else if activeTab.loading}
      <div class="empty-state">
        <div class="empty-title">Loading {baseName(activeTab.path)}...</div>
      </div>
    {:else if activeTab.error}
      <div class="empty-state error">
        <div class="empty-title">Failed to open file</div>
        <p>{activeTab.error}</p>
      </div>
    {:else if activeTab.tooLarge}
      <div class="empty-state">
        <div class="empty-title">File is too large to edit</div>
        <p>{baseName(activeTab.path)} is {(activeTab.size / (1024 * 1024)).toFixed(2)} MiB (limit is 2 MiB).</p>
      </div>
    {:else if activeTab.binary}
      <div class="empty-state">
        <div class="empty-title">Binary file</div>
        <p>{baseName(activeTab.path)} cannot be displayed in the text editor.</p>
      </div>
    {/if}
  </div>
</section>

<style>
  .editor-pane {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: #ffffff0d;
    border-radius: 16px;
    overflow: hidden;
  }

  .tab-bar {
    height: 32px;
    padding: 4px 6px 0;
    gap: 2px;
    display: flex;
    align-items: stretch;
    background: transparent;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    overflow-x: auto;
    flex-shrink: 0;
  }

  @media (max-width: 768px) {
    .tab-bar {
      display: none;
    }
  }

  .tab {
    display: flex;
    align-items: center;
    border-radius: 8px 8px 0 0;
    background: transparent;
    color: rgba(255, 255, 255, 0.5);
    flex-shrink: 0;
    max-width: 220px;
    transition: background 0.12s ease, color 0.12s ease;
  }

  .tab:hover {
    background: rgba(255, 255, 255, 0.05);
    color: #ffffff;
  }

  .tab.active {
    background: #161616;
    color: #ffffff;
  }

  .tab-label {
    height: 100%;
    padding: 0 4px 0 10px;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .tab-name {
    font-family: 'Allo', var(--font-ui);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tab-devicon {
    font-size: 13px;
    line-height: 1;
    flex-shrink: 0;
  }

  .tab-file-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    opacity: 0.6;
  }

  .dirty-dot {
    font-size: 8px;
    color: #ff0051;
  }

  .tab-close {
    width: 18px;
    height: 18px;
    margin-right: 4px;
    border-radius: 50%;
    color: rgba(255, 255, 255, 0.4);
    font-size: 13px;
    display: grid;
    place-items: center;
  }

  .tab-close:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
  }

  .breadcrumb-bar {
    height: 26px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    background: #161616;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.45);
    flex-shrink: 0;
  }

  .breadcrumb-path {
    font-family: var(--font-mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .breadcrumb-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .save-state {
    font-size: 10px;
    color: rgba(255, 255, 255, 0.4);
  }

  .save-state.dirty {
    color: #d29922;
  }

  .save-btn {
    height: 20px;
    padding: 0 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    font-size: 10.5px;
    font-weight: 600;
    color: #ffffff;
  }

  .save-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.14);
  }

  .run-btn {
    height: 20px;
    padding: 0 10px;
    border-radius: 999px;
    background: #5dba0024;
    border: 1px solid #5dba0066;
    font-size: 10.5px;
    font-weight: 600;
    color: #5dba00;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .run-btn svg {
    width: 9px;
    height: 9px;
  }

  .run-btn:hover:not(:disabled) {
    background: #5dba0038;
    border-color: #5dba00;
  }

  .editor-body {
    flex: 1;
    min-height: 0;
    position: relative;
    overflow: hidden;
  }

  .monaco-host {
    width: 100%;
    height: 100%;
  }

  .monaco-host.hidden {
    display: none;
  }

  .empty-state {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--muted);
    text-align: center;
    padding: 24px;
  }

  .empty-state.error {
    color: var(--danger);
  }

  .empty-title {
    font-size: 15px;
    font-weight: 500;
    color: var(--fg);
  }

  .empty-state.error .empty-title {
    color: var(--danger);
  }

  .shortcuts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px 18px;
    margin-top: 6px;
    font-size: 12px;
  }

  kbd {
    font-family: var(--font-mono);
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--header-bg);
    border: none;
    color: var(--fg);
    margin-right: 4px;
  }

  .editor-pane :global(.monaco-editor .iPadShowKeyboard) {
    display: none !important;
  }
</style>
