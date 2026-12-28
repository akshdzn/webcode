<script lang="ts">
  import { onMount } from 'svelte';
  import CodeSquareIcon from '@solar-icons/svelte/bold/code-square';
  import FolderIcon from '@solar-icons/svelte/bold/folder';
  import CloseCircleIcon from '@solar-icons/svelte/bold/close-circle';
  import FileIcon from '@solar-icons/svelte/bold-duotone/file';
  import type { KernelSession } from './kernel';
  import {
    PROJECTS_ROOT,
    baseName,
    createProject,
    deleteProject,
    joinPath,
    listProjects,
    readFile,
    writeFile,
    type FsEntry,
  } from './fs';
  import StartPage from './lib/StartPage.svelte';
  import FileExplorer from './lib/FileExplorer.svelte';
  import EditorPane, { type EditorTab } from './lib/EditorPane.svelte';
  import TerminalPane from './lib/TerminalPane.svelte';
  import { getFileDevicon } from './lib/fileIcons';
  import { buildRunCommand, getRunnerForPath, shellQuote } from './lib/runner';

  const STORAGE_KEY = 'webcode.activeProject';

  let vmStatus = $state<'booting' | 'ready' | 'exited' | 'error'>('booting');
  let session = $state<KernelSession | undefined>(undefined);

  // Projects / Start Page states
  let projects = $state<FsEntry[]>([]);
  let projectsLoading = $state(false);
  let projectsError = $state<string | null>(null);
  let activeProject = $state<string | null>(null);
  let initialProjectChecked = $state(false);

  // Workbench layout state
  let sidebarVisible = $state(true);
  let sidebarWidth = $state(243);
  let terminalVisible = $state(true);
  let terminalMaximized = $state(false);
  let terminalHeight = $state(152);
  let mobileTerminalExpanded = $state(false);
  let mobileActivePane = $state<'files' | 'editor'>('files');
  let isResizingSidebar = $state(false);
  let isResizingTerminal = $state(false);

  // Editor tab state
  let tabs = $state<EditorTab[]>([]);
  let activeFilePath = $state<string | null>(null);
  let cursorLine = $state(1);
  let cursorCol = $state(1);
  let cursorLang = $state('plaintext');

  let terminalPane: TerminalPane | undefined;
  let explorerRef: FileExplorer | undefined = $state();

  const activeTab = $derived(tabs.find((t) => t.path === activeFilePath) ?? null);
  const projectRoot = $derived(activeProject ? joinPath(PROJECTS_ROOT, activeProject) : PROJECTS_ROOT);

  function saveActiveProjectToStorage(name: string | null) {
    try {
      if (name) {
        localStorage.setItem(STORAGE_KEY, name);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors (private mode, etc.)
    }
  }

  function loadActiveProjectFromStorage(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function cdTerminalTo(dir: string) {
    if (session && vmStatus === 'ready') {
      session.write(`cd -- ${shellQuote(dir)}\r`);
    }
  }

  async function refreshProjects(checkInitial = false) {
    if (!session) return;
    projectsLoading = true;
    projectsError = null;
    try {
      const list = await listProjects(session);
      projects = list;

      if (checkInitial && !initialProjectChecked) {
        initialProjectChecked = true;
        const saved = loadActiveProjectFromStorage();
        if (saved && list.some((p) => p.name === saved)) {
          activeProject = saved;
          cdTerminalTo(joinPath(PROJECTS_ROOT, saved));
        } else {
          activeProject = null;
          if (saved) saveActiveProjectToStorage(null);
        }
      }
    } catch (err) {
      projectsError = err instanceof Error ? err.message : String(err);
    } finally {
      projectsLoading = false;
    }
  }

  async function ensureBuildEssential(vm: KernelSession) {
    try {
      const check = await vm.exec('dpkg', ['-s', 'build-essential'], { encoding: 'utf8' });
      if (check.exitCode === 0) return;
    } catch {
      // Proceed to install if package check fails
    }
    vm.write('apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential\r');
  }

  function handleSessionReady(vm: KernelSession) {
    session = vm;
    void (async () => {
      await refreshProjects(true);
      await ensureBuildEssential(vm);
    })();
  }

  function handleOpenProject(name: string) {
    if (activeProject !== name) {
      tabs = [];
      activeFilePath = null;
      mobileActivePane = 'files';
      cursorLine = 1;
      cursorCol = 1;
      cursorLang = 'plaintext';
    }
    activeProject = name;
    saveActiveProjectToStorage(name);
    cdTerminalTo(joinPath(PROJECTS_ROOT, name));
  }

  function handleBackToProjects() {
    tabs = [];
    activeFilePath = null;
    activeProject = null;
    mobileActivePane = 'files';
    saveActiveProjectToStorage(null);
    cdTerminalTo(PROJECTS_ROOT);
    if (session && vmStatus === 'ready') {
      void refreshProjects(false);
    }
  }

  async function handleCreateProject(name: string) {
    if (!session) throw new Error('Debian VM is not ready');
    await createProject(session, name);
    await refreshProjects(false);
    handleOpenProject(name);
  }

  async function handleDeleteProject(name: string) {
    if (!session) throw new Error('Debian VM is not ready');
    await deleteProject(session, name);
    if (activeProject === name) {
      activeProject = null;
      tabs = [];
      activeFilePath = null;
      saveActiveProjectToStorage(null);
      cdTerminalTo(PROJECTS_ROOT);
    }
    await refreshProjects(false);
  }

  async function openFile(path: string) {
    if (!session) return;
    const existing = tabs.find((t) => t.path === path);
    if (existing) {
      activeFilePath = path;
      mobileActivePane = 'editor';
      return;
    }

    const newTab: EditorTab = {
      path,
      content: '',
      savedContent: '',
      dirty: false,
      saving: false,
      loading: true,
      error: null,
      binary: false,
      tooLarge: false,
      size: 0,
    };
    tabs = [...tabs, newTab];
    activeFilePath = path;
    mobileActivePane = 'editor';

    try {
      const result = await readFile(session, path);
      tabs = tabs.map((t) =>
        t.path === path
          ? {
              ...t,
              content: result.content,
              savedContent: result.content,
              dirty: false,
              loading: false,
              binary: result.binary,
              tooLarge: result.tooLarge,
              size: result.size,
            }
          : t
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      tabs = tabs.map((t) => (t.path === path ? { ...t, loading: false, error: msg } : t));
    }
  }

  function closeTab(path: string) {
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx === -1) return;
    const nextTabs = tabs.filter((t) => t.path !== path);
    tabs = nextTabs;
    if (activeFilePath === path) {
      if (nextTabs.length === 0) {
        activeFilePath = null;
        mobileActivePane = 'files';
      } else {
        const nextIdx = Math.min(idx, nextTabs.length - 1);
        activeFilePath = nextTabs[nextIdx].path;
      }
    } else if (nextTabs.length === 0) {
      mobileActivePane = 'files';
    }
  }

  function handleContentChange(path: string, content: string) {
    tabs = tabs.map((t) =>
      t.path === path
        ? {
            ...t,
            content,
            dirty: content !== t.savedContent,
          }
        : t
    );
  }

  async function saveFile(path: string) {
    if (!session) return;
    const tab = tabs.find((t) => t.path === path);
    if (!tab || !tab.dirty || tab.saving || tab.binary || tab.tooLarge) return;

    tabs = tabs.map((t) => (t.path === path ? { ...t, saving: true } : t));
    const snapshot = tab.content;
    try {
      await writeFile(session, path, snapshot);
      tabs = tabs.map((t) =>
        t.path === path
          ? {
              ...t,
              savedContent: snapshot,
              dirty: t.content !== snapshot,
              saving: false,
            }
          : t
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      tabs = tabs.map((t) => (t.path === path ? { ...t, saving: false, error: msg } : t));
    }
  }

  function showAndFocusTerminal() {
    terminalVisible = true;
    terminalMaximized = false;
    requestAnimationFrame(() => terminalPane?.focus());
  }

  async function runFile(path: string) {
    if (!session || vmStatus !== 'ready') return;
    const spec = getRunnerForPath(path);
    if (!spec) return;

    const tab = tabs.find((t) => t.path === path);
    if (!tab || tab.loading || tab.error || tab.binary || tab.tooLarge) return;

    if (tab.dirty) {
      await saveFile(path);
      const updated = tabs.find((t) => t.path === path);
      if (updated?.error) return;
    }

    showAndFocusTerminal();
    session.write(`${buildRunCommand(spec, path)}\r`);
  }

  function handleFileRenamed(oldPath: string, newPath: string) {
    const prefix = oldPath + '/';
    tabs = tabs.map((t) => {
      if (t.path === oldPath) return { ...t, path: newPath };
      if (t.path.startsWith(prefix)) return { ...t, path: newPath + t.path.slice(oldPath.length) };
      return t;
    });
    if (activeFilePath === oldPath) {
      activeFilePath = newPath;
    } else if (activeFilePath && activeFilePath.startsWith(prefix)) {
      activeFilePath = newPath + activeFilePath.slice(oldPath.length);
    }
  }

  function handleFileDeleted(deletedPath: string) {
    const prefix = deletedPath + '/';
    const remaining = tabs.filter((t) => t.path !== deletedPath && !t.path.startsWith(prefix));
    tabs = remaining;
    if (activeFilePath && (activeFilePath === deletedPath || activeFilePath.startsWith(prefix))) {
      activeFilePath = remaining.length > 0 ? remaining[remaining.length - 1].path : null;
    }
  }

  // Drag splitters
  function startSidebarResize(e: PointerEvent) {
    e.preventDefault();
    isResizingSidebar = true;
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMove = (ev: PointerEvent) => {
      const next = Math.max(160, Math.min(480, startWidth + (ev.clientX - startX)));
      sidebarWidth = next;
    };
    const onUp = () => {
      isResizingSidebar = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startTerminalResize(e: PointerEvent) {
    e.preventDefault();
    isResizingTerminal = true;
    if (terminalMaximized) terminalMaximized = false;
    const startY = e.clientY;
    const startHeight = terminalHeight;
    const maxHeight = Math.max(200, Math.floor(window.innerHeight * 0.72));

    const onMove = (ev: PointerEvent) => {
      const next = Math.max(100, Math.min(maxHeight, startHeight + (startY - ev.clientY)));
      terminalHeight = next;
    };
    const onUp = () => {
      isResizingTerminal = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'F5' && activeProject && activeFilePath) {
      if (getRunnerForPath(activeFilePath)) {
        e.preventDefault();
        void runFile(activeFilePath);
      }
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;

    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      sidebarVisible = !sidebarVisible;
    } else if (e.key === '`') {
      e.preventDefault();
      terminalVisible = !terminalVisible;
      if (terminalVisible) {
        requestAnimationFrame(() => terminalPane?.focus());
      }
    } else if (key === 's' && activeProject && activeFilePath) {
      e.preventDefault();
      void saveFile(activeFilePath);
    } else if (key === 'w' && activeProject && activeFilePath) {
      e.preventDefault();
      closeTab(activeFilePath);
    }
  }

  onMount(() => {
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  });

  const statusLabel = $derived.by(() => {
    switch (vmStatus) {
      case 'booting':
        return 'Booting Debian...';
      case 'ready':
        return 'Debian Ready';
      case 'exited':
        return 'VM Exited';
      case 'error':
        return 'VM Error';
    }
  });
</script>

<div
  class={[
    'ide-shell',
    {
      'home-mode': !activeProject,
      'resizing-sidebar': isResizingSidebar,
      'resizing-terminal': isResizingTerminal,
    },
  ]}
>
  <div class="main-row">
    <div
      class={[
        'workspace-area',
        { collapsed: activeProject && terminalVisible && terminalMaximized },
      ]}
    >
      {#if activeProject}
        <div
          class={[
            'sidebar-container',
            { collapsed: !sidebarVisible, 'mobile-active': mobileActivePane === 'files' },
          ]}
          style={`width: ${sidebarVisible ? sidebarWidth : 0}px`}
          aria-hidden={!sidebarVisible}
        >
          <div class="sidebar-inner" style={`width: ${sidebarWidth}px`}>
            <FileExplorer
              bind:this={explorerRef}
              {session}
              {vmStatus}
              projectName={activeProject}
              rootPath={projectRoot}
              {activeFilePath}
              onOpenFile={openFile}
              onFileRenamed={handleFileRenamed}
              onFileDeleted={handleFileDeleted}
              onBackToProjects={handleBackToProjects}
            />
          </div>
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class={['splitter-v', { collapsed: !sidebarVisible }]}
          role="separator"
          aria-orientation="vertical"
          onpointerdown={startSidebarResize}
        ></div>

        <div class={['editor-container', { 'mobile-active': mobileActivePane === 'editor' }]}>
          <EditorPane
            {tabs}
            activePath={activeFilePath}
            {projectRoot}
            canRun={vmStatus === 'ready'}
            onSelectTab={(path) => {
              activeFilePath = path;
              mobileActivePane = 'editor';
            }}
            onCloseTab={closeTab}
            onContentChange={handleContentChange}
            onSave={saveFile}
            onRun={runFile}
            onCursorChange={(line, col, lang) => {
              cursorLine = line;
              cursorCol = col;
              cursorLang = lang;
            }}
          />
        </div>
      {:else}
        <StartPage
          {projects}
          loading={projectsLoading}
          {vmStatus}
          error={projectsError}
          onOpen={handleOpenProject}
          onCreate={handleCreateProject}
          onDelete={handleDeleteProject}
          onRefresh={() => refreshProjects(false)}
        />
      {/if}
    </div>

    {#if activeProject}
      <nav
        class={['mobile-pill-tabs', { collapsed: terminalVisible && terminalMaximized }]}
        aria-label="Workspace panes"
      >
        <button
          type="button"
          class={['mobile-pill', { active: mobileActivePane === 'files' }]}
          onclick={() => (mobileActivePane = 'files')}
        >
          <FolderIcon size={14} color="currentColor" />
          <span>Files</span>
        </button>

        {#each tabs as tab (tab.path)}
          <div
            class={[
              'mobile-pill',
              'file-pill',
              { active: mobileActivePane === 'editor' && activeFilePath === tab.path },
            ]}
          >
            <button
              type="button"
              class="mobile-pill-select"
              onclick={() => {
                activeFilePath = tab.path;
                mobileActivePane = 'editor';
              }}
            >
              {#if getFileDevicon(tab.path)}
                <i class={getFileDevicon(tab.path)} aria-hidden="true"></i>
              {:else}
                <FileIcon size={13} color="currentColor" />
              {/if}
              <span class="mobile-pill-name">{baseName(tab.path)}</span>
              {#if tab.dirty}
                <span class="mobile-pill-dirty" aria-label="Unsaved changes"></span>
              {/if}
            </button>
            <button
              type="button"
              class="mobile-pill-close"
              onclick={() => closeTab(tab.path)}
              aria-label={`Close ${baseName(tab.path)}`}
            >
              <CloseCircleIcon size={13} color="currentColor" />
            </button>
          </div>
        {/each}
      </nav>

      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class={['splitter-h', { collapsed: !terminalVisible || terminalMaximized }]}
        role="separator"
        aria-orientation="horizontal"
        onpointerdown={startTerminalResize}
      ></div>
    {/if}

    <div
      class={[
        'terminal-container',
        {
          collapsed: activeProject && !terminalVisible,
          maximized: activeProject && terminalVisible && terminalMaximized,
          'home-terminal': !activeProject,
          'mobile-expanded': !activeProject && mobileTerminalExpanded,
        }
      ]}
      style={activeProject && terminalVisible && !terminalMaximized
        ? `flex-basis: ${terminalHeight}px`
        : undefined}
    >
      <TerminalPane
        bind:this={terminalPane}
        visible={!activeProject || terminalVisible}
        maximized={terminalMaximized}
        embedded={!activeProject}
        mobileExpanded={mobileTerminalExpanded}
        onToggleMobileExpand={() => (mobileTerminalExpanded = !mobileTerminalExpanded)}
        onToggleMaximize={() => (terminalMaximized = !terminalMaximized)}
        onClose={() => {
          terminalVisible = false;
          terminalMaximized = false;
        }}
        onSessionReady={handleSessionReady}
        onStatusChange={(status) => (vmStatus = status)}
      />
    </div>
  </div>

  {#if activeProject}
    <footer class="status-bar">
      <div class="status-left">
        <span class={`vm-badge ${vmStatus}`} title={statusLabel}>
          <span class="vm-dot"></span>
          <button
            class="status-project-btn"
            onclick={handleBackToProjects}
            title="Switch project (Home)"
          >
            {activeProject}
          </button>
        </span>

        <div class="status-icons">
          <button
            class={['status-icon-btn', { active: terminalVisible }]}
            onclick={() => {
              terminalVisible = !terminalVisible;
              if (!terminalVisible) terminalMaximized = false;
            }}
            title="Toggle Terminal (Ctrl+`)"
            aria-label="Toggle Terminal"
          >
            <CodeSquareIcon size={12} color="currentColor" />
          </button>
          <button
            class={['status-icon-btn', { active: sidebarVisible }]}
            onclick={() => (sidebarVisible = !sidebarVisible)}
            title="Toggle Explorer (Ctrl+B)"
            aria-label="Toggle Explorer"
          >
            <FolderIcon size={12} color="currentColor" />
          </button>
        </div>
      </div>

      <div class="status-right">
        {#if activeTab && !activeTab.loading && !activeTab.error && !activeTab.binary && !activeTab.tooLarge}
          <span>Ln{cursorLine}, Col{cursorCol}</span>
          <span class="lang">{cursorLang}</span>
          <span>UTF-8</span>
        {/if}
      </div>
    </footer>
  {/if}
</div>

<style>
  .ide-shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: #090909;
  }

  .main-row {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 8px 8px 0;
  }

  .ide-shell.home-mode .main-row {
    flex-direction: row;
    padding: 8px;
    gap: 8px;
  }

  .workspace-area {
    flex: 1 1 0%;
    min-height: 0;
    display: flex;
    overflow: hidden;
    opacity: 1;
    transition: flex-grow 0.28s cubic-bezier(0.22, 1, 0.36, 1),
      flex-basis 0.28s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.2s ease;
  }

  .ide-shell.home-mode .workspace-area {
    flex: 0 0 clamp(320px, 41.9%, 493px);
    height: 100%;
    transition: none;
  }

  .workspace-area.collapsed {
    flex: 0 0 0%;
    opacity: 0;
    pointer-events: none;
  }

  .sidebar-container {
    flex-shrink: 0;
    height: 100%;
    overflow: hidden;
    opacity: 1;
    transition: width 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
  }

  .sidebar-container.collapsed {
    opacity: 0;
    pointer-events: none;
  }

  .sidebar-inner {
    height: 100%;
    min-width: 160px;
  }

  .editor-container {
    flex: 1;
    min-width: 0;
    height: 100%;
    overflow: hidden;
  }

  .splitter-v {
    width: 8px;
    background: transparent;
    cursor: col-resize;
    flex-shrink: 0;
    position: relative;
    opacity: 1;
    transition: width 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
  }

  .splitter-v.collapsed {
    width: 0;
    opacity: 0;
    pointer-events: none;
  }

  .splitter-v::after {
    content: '';
    position: absolute;
    left: 3px;
    top: 16px;
    bottom: 16px;
    width: 2px;
    border-radius: 2px;
    background: transparent;
    transition: background 0.12s ease;
  }

  .splitter-v:hover::after {
    background: rgba(255, 255, 255, 0.25);
  }

  .splitter-h {
    height: 8px;
    background: transparent;
    cursor: row-resize;
    flex-shrink: 0;
    position: relative;
    opacity: 1;
    transition: height 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
  }

  .splitter-h.collapsed {
    height: 0;
    opacity: 0;
    pointer-events: none;
  }

  .splitter-h::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 16px;
    right: 16px;
    height: 2px;
    border-radius: 2px;
    background: transparent;
    transition: background 0.12s ease;
  }

  .splitter-h:hover::after {
    background: rgba(255, 255, 255, 0.25);
  }

  .terminal-container {
    flex: 0 0 152px;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    opacity: 1;
    transition: flex-grow 0.28s cubic-bezier(0.22, 1, 0.36, 1),
      flex-basis 0.28s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.2s ease;
  }

  .terminal-container.collapsed {
    flex: 0 0 0%;
    opacity: 0;
    pointer-events: none;
  }

  .terminal-container.maximized {
    flex: 1 1 0%;
    opacity: 1;
  }

  .terminal-container.home-terminal {
    flex: 1;
    min-width: 0;
    height: 100%;
    background: #ffffff0d;
    border-radius: 16px;
    overflow: hidden;
    transition: none;
  }

  .ide-shell.resizing-sidebar .sidebar-container,
  .ide-shell.resizing-sidebar .splitter-v {
    transition: none;
  }

  .ide-shell.resizing-terminal .terminal-container,
  .ide-shell.resizing-terminal .workspace-area,
  .ide-shell.resizing-terminal .splitter-h {
    transition: none;
  }

  .status-bar {
    height: 20px;
    padding: 0 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #090909;
    font-family: 'Allo', var(--font-ui);
    font-size: 10px;
    line-height: 1;
    color: rgba(255, 255, 255, 0.5);
    flex-shrink: 0;
    user-select: none;
  }

  .status-left,
  .status-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .vm-badge {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .vm-dot {
    width: 4px;
    height: 4px;
    border-radius: 32px;
    background: rgba(255, 255, 255, 0.4);
    flex-shrink: 0;
  }

  .vm-badge.ready .vm-dot {
    background: #5dba00;
    box-shadow: 0 0 2px #5dba00, 0 0 8px #5dba00;
  }

  .vm-badge.booting .vm-dot {
    background: #d29922;
    box-shadow: 0 0 2px #d29922, 0 0 8px #d29922;
  }

  .vm-badge.error .vm-dot,
  .vm-badge.exited .vm-dot {
    background: #ff0051;
    box-shadow: 0 0 2px #ff0051, 0 0 8px #ff0051;
  }

  .status-project-btn {
    font-family: 'Allo', var(--font-ui);
    font-size: 10px;
    color: rgba(255, 255, 255, 0.5);
    transition: color 0.12s ease;
  }

  .status-project-btn:hover {
    color: #ffffff;
  }

  .status-icons {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 4px;
  }

  .status-icon-btn {
    width: 12px;
    height: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    opacity: 0.35;
    transition: opacity 0.15s ease;
  }

  .status-icon-btn.active {
    opacity: 0.9;
  }

  .status-icon-btn:hover {
    opacity: 1;
  }

  .lang {
    text-transform: capitalize;
  }

  .mobile-pill-tabs {
    display: none;
  }

  @media (max-width: 768px) {
    .status-icons {
      display: none;
    }

    .ide-shell:not(.home-mode) .splitter-v,
    .ide-shell:not(.home-mode) .splitter-h {
      display: none;
    }

    .ide-shell:not(.home-mode) .sidebar-container,
    .ide-shell:not(.home-mode) .editor-container {
      display: none;
    }

    .ide-shell:not(.home-mode) .sidebar-container.mobile-active,
    .ide-shell:not(.home-mode) .editor-container.mobile-active {
      display: block;
      width: 100% !important;
      flex: 1 1 0%;
      min-width: 0;
      height: 100%;
      opacity: 1;
      pointer-events: auto;
    }

    .ide-shell:not(.home-mode) .sidebar-inner {
      width: 100% !important;
      min-width: 0;
    }

    .ide-shell:not(.home-mode) .mobile-pill-tabs {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 2px;
      overflow-x: auto;
      scrollbar-width: none;
      flex-shrink: 0;
    }

    .ide-shell:not(.home-mode) .mobile-pill-tabs::-webkit-scrollbar {
      display: none;
    }

    .ide-shell:not(.home-mode) .mobile-pill-tabs.collapsed {
      display: none;
    }

    .mobile-pill {
      height: 30px;
      padding: 0 12px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(255, 255, 255, 0.07);
      color: rgba(255, 255, 255, 0.65);
      font-family: 'Allo', var(--font-ui);
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .mobile-pill.file-pill {
      padding: 0 6px 0 12px;
      gap: 4px;
    }

    .mobile-pill.active {
      background: #ffffff;
      color: #090909;
    }

    .mobile-pill-select {
      height: 100%;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: inherit;
    }

    .mobile-pill-select i {
      font-size: 13px;
      line-height: 1;
    }

    .mobile-pill-name {
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .mobile-pill-dirty {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #ff0051;
      flex-shrink: 0;
    }

    .mobile-pill-close {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      opacity: 0.55;
      color: inherit;
    }

    .mobile-pill-close:active {
      opacity: 1;
    }

    .ide-shell:not(.home-mode) .terminal-container:not(.collapsed):not(.maximized) {
      flex: 0 0 34% !important;
    }

    .ide-shell.home-mode .main-row {
      position: relative;
      flex-direction: column;
      padding: 8px;
      gap: 0;
    }

    .ide-shell.home-mode .workspace-area {
      flex: 1 1 0%;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    .ide-shell.home-mode .terminal-container.home-terminal {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: 8px;
      width: auto;
      height: 50%;
      border-radius: 16px;
      z-index: 20;
      pointer-events: none;
      clip-path: inset(calc(100% - 60px) calc(50% - 32px) 16px calc(50% - 32px) round 999px);
      will-change: clip-path;
      transition: clip-path 0.34s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .ide-shell.home-mode .terminal-container.home-terminal.mobile-expanded {
      pointer-events: auto;
      clip-path: inset(0px 0px 0px 0px round 16px);
    }
  }
</style>
