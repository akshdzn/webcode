<script lang="ts">
  import { untrack } from 'svelte';
  import RoundAltArrowLeftIcon from '@solar-icons/svelte/bold/round-alt-arrow-left';
  import FileAddIcon from '@solar-icons/svelte/bold/file-add';
  import AddFolderIcon from '@solar-icons/svelte/bold/add-folder';
  import RefreshCircleIcon from '@solar-icons/svelte/bold/refresh-circle';
  import FolderIcon from '@solar-icons/svelte/bold-duotone/folder';
  import FileIcon from '@solar-icons/svelte/bold-duotone/file';
  import { getFileDevicon } from './fileIcons';
  import type { KernelSession } from '../kernel';
  import {
    createDir,
    createFile,
    deleteEntry,
    joinPath,
    listDir,
    moveEntry,
    parentDir,
    renameEntry,
    validateEntryName,
    type FsEntry,
  } from '../fs';

  interface Props {
    session: KernelSession | undefined;
    vmStatus: 'booting' | 'ready' | 'exited' | 'error';
    projectName: string;
    rootPath: string;
    activeFilePath: string | null;
    onOpenFile: (path: string) => void;
    onFileRenamed: (oldPath: string, newPath: string) => void;
    onFileDeleted: (path: string) => void;
    onBackToProjects: () => void;
  }

  interface FlatRow {
    entry: FsEntry;
    depth: number;
  }

  interface PendingCreate {
    parentPath: string;
    kind: 'file' | 'folder';
    depth: number;
  }

  let {
    session,
    vmStatus,
    projectName,
    rootPath,
    activeFilePath,
    onOpenFile,
    onFileRenamed,
    onFileDeleted,
    onBackToProjects,
  }: Props = $props();

  let childrenMap = $state<Record<string, FsEntry[]>>({});
  let expanded = $state<Record<string, boolean>>({});
  let loadingDirs = $state<Record<string, boolean>>({});
  let rootError = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let pendingCreate = $state<PendingCreate | null>(null);
  let createInput = $state('');
  let renamingPath = $state<string | null>(null);
  let renameInput = $state('');
  let confirmingDelete = $state<string | null>(null);
  let draggedEntry = $state<FsEntry | null>(null);
  let dropTargetDir = $state<string | null>(null);

  let lastLoadedKey = '';
  let refreshInFlight = false;
  let refreshTurns = $state(0);
  let autoExpandTimer: number | null = null;
  let autoExpandTarget: string | null = null;

  function handleRefreshClick() {
    if (vmStatus !== 'ready') return;
    refreshTurns += 1;
    void refreshAll();
  }

  const POLL_INTERVAL_MS = 2000;
  const AUTO_EXPAND_DELAY_MS = 600;
  const DRAG_MIME = 'application/x-webcode-path';

  function focusEl(node: HTMLInputElement) {
    node.focus();
    node.select();
  }

  function entriesEqual(a: FsEntry[] | undefined, b: FsEntry[]): boolean {
    if (!a || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (
        a[i].name !== b[i].name ||
        a[i].path !== b[i].path ||
        a[i].isDir !== b[i].isDir ||
        a[i].isSymlink !== b[i].isSymlink ||
        a[i].size !== b[i].size
      ) {
        return false;
      }
    }
    return true;
  }

  async function loadDirEntries(dirPath: string, silent = false) {
    if (!session) return;
    if (!silent) {
      loadingDirs = { ...loadingDirs, [dirPath]: true };
      if (dirPath === rootPath) rootError = null;
    }
    try {
      const entries = await listDir(session, dirPath);
      if (!entriesEqual(childrenMap[dirPath], entries)) {
        childrenMap = { ...childrenMap, [dirPath]: entries };
      }
      if (dirPath === rootPath && rootError) rootError = null;
    } catch (err) {
      if (silent && dirPath !== rootPath) {
        // Folder was likely removed or renamed from the terminal; collapse it silently.
        const nextExpanded = { ...expanded };
        delete nextExpanded[dirPath];
        expanded = nextExpanded;
        const nextChildren = { ...childrenMap };
        delete nextChildren[dirPath];
        childrenMap = nextChildren;
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (dirPath === rootPath) {
        rootError = msg;
      } else {
        actionError = msg;
      }
    } finally {
      if (!silent) {
        const next = { ...loadingDirs };
        delete next[dirPath];
        loadingDirs = next;
      }
    }
  }

  export async function refreshAll(opts?: { silent?: boolean }) {
    const silent = opts?.silent ?? false;
    if (!session || vmStatus !== 'ready' || refreshInFlight) return;
    refreshInFlight = true;
    const currentRoot = rootPath;
    if (!silent) actionError = null;
    try {
      const dirsToReload = [currentRoot, ...Object.keys(expanded).filter((p) => expanded[p])];
      const uniqueDirs = Array.from(new Set(dirsToReload));
      for (const dir of uniqueDirs) {
        if (rootPath !== currentRoot) break;
        await loadDirEntries(dir, silent);
      }
    } finally {
      refreshInFlight = false;
    }
  }

  $effect(() => {
    const ready = vmStatus === 'ready' && Boolean(session);
    const key = ready ? rootPath : '';
    if (key && key !== lastLoadedKey) {
      lastLoadedKey = key;
      untrack(() => {
        childrenMap = {};
        expanded = {};
        rootError = null;
        actionError = null;
        pendingCreate = null;
        renamingPath = null;
        confirmingDelete = null;
        void loadDirEntries(rootPath);
      });
    } else if (!ready) {
      lastLoadedKey = '';
    }
  });

  // Periodically sync expanded folders with changes made in the terminal.
  $effect(() => {
    if (vmStatus !== 'ready' || !session) return;

    const tick = () => {
      if (document.hidden) return;
      if (pendingCreate || renamingPath || confirmingDelete || draggedEntry) return;
      void refreshAll({ silent: true });
    };

    const timer = window.setInterval(tick, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  });

  function flatten(dirPath: string, depth: number, out: FlatRow[]) {
    const items = childrenMap[dirPath];
    if (!items) return;
    for (const entry of items) {
      out.push({ entry, depth });
      if (entry.isDir && expanded[entry.path]) {
        flatten(entry.path, depth + 1, out);
      }
    }
  }

  const rows = $derived.by(() => {
    const out: FlatRow[] = [];
    flatten(rootPath, 0, out);
    return out;
  });

  async function toggleDir(entry: FsEntry) {
    if (!session) return;
    const isOpen = Boolean(expanded[entry.path]);
    if (isOpen) {
      const next = { ...expanded };
      delete next[entry.path];
      expanded = next;
      return;
    }
    expanded = { ...expanded, [entry.path]: true };
    if (!childrenMap[entry.path]) {
      await loadDirEntries(entry.path);
    }
  }

  async function startCreate(kind: 'file' | 'folder', parentPath = rootPath, depth = 0) {
    actionError = null;
    renamingPath = null;
    confirmingDelete = null;
    if (parentPath !== rootPath && !expanded[parentPath]) {
      expanded = { ...expanded, [parentPath]: true };
      if (!childrenMap[parentPath]) {
        await loadDirEntries(parentPath);
      }
    }
    createInput = '';
    pendingCreate = { parentPath, kind, depth };
  }

  async function submitCreate() {
    if (!session || !pendingCreate) return;
    const trimmed = createInput.trim();
    if (!trimmed) {
      pendingCreate = null;
      return;
    }
    const err = validateEntryName(trimmed);
    if (err) {
      actionError = err;
      return;
    }

    const { parentPath, kind } = pendingCreate;
    const target = joinPath(parentPath, trimmed);
    pendingCreate = null;
    actionError = null;

    try {
      if (kind === 'file') {
        await createFile(session, target);
      } else {
        await createDir(session, target);
      }
      await loadDirEntries(parentPath);
      if (kind === 'file') {
        onOpenFile(target);
      }
    } catch (e) {
      actionError = e instanceof Error ? e.message : String(e);
    }
  }

  function startRename(entry: FsEntry) {
    actionError = null;
    pendingCreate = null;
    confirmingDelete = null;
    renamingPath = entry.path;
    renameInput = entry.name;
  }

  async function submitRename(entry: FsEntry) {
    if (!session || renamingPath !== entry.path) return;
    const trimmed = renameInput.trim();
    renamingPath = null;
    if (!trimmed || trimmed === entry.name) return;

    const err = validateEntryName(trimmed);
    if (err) {
      actionError = err;
      return;
    }

    const dir = parentDir(entry.path);
    const nextPath = joinPath(dir, trimmed);
    actionError = null;
    try {
      await renameEntry(session, entry.path, nextPath);
      onFileRenamed(entry.path, nextPath);
      await loadDirEntries(dir);
    } catch (e) {
      actionError = e instanceof Error ? e.message : String(e);
    }
  }

  async function confirmDeleteEntry(entry: FsEntry) {
    if (!session) return;
    confirmingDelete = null;
    actionError = null;
    try {
      await deleteEntry(session, entry.path);
      onFileDeleted(entry.path);
      await loadDirEntries(parentDir(entry.path));
    } catch (e) {
      actionError = e instanceof Error ? e.message : String(e);
    }
  }

  function clearAutoExpand() {
    if (autoExpandTimer !== null) {
      window.clearTimeout(autoExpandTimer);
      autoExpandTimer = null;
    }
    autoExpandTarget = null;
  }

  function clearDragState() {
    clearAutoExpand();
    draggedEntry = null;
    dropTargetDir = null;
  }

  function canDropInto(entry: FsEntry | null, targetDir: string): boolean {
    if (!entry || vmStatus !== 'ready' || !session) return false;
    if (entry.path === targetDir) return false;
    if (parentDir(entry.path) === targetDir) return false;
    if (entry.isDir && targetDir.startsWith(entry.path + '/')) return false;
    return true;
  }

  function scheduleAutoExpand(dirPath: string) {
    if (dirPath === rootPath || expanded[dirPath]) {
      clearAutoExpand();
      return;
    }
    if (autoExpandTarget === dirPath) return;
    clearAutoExpand();
    autoExpandTarget = dirPath;
    autoExpandTimer = window.setTimeout(() => {
      autoExpandTimer = null;
      autoExpandTarget = null;
      if (!draggedEntry || expanded[dirPath]) return;
      expanded = { ...expanded, [dirPath]: true };
      if (!childrenMap[dirPath]) {
        void loadDirEntries(dirPath);
      }
    }, AUTO_EXPAND_DELAY_MS);
  }

  function remapMovedFolderState(oldPath: string, newPath: string) {
    const prefix = oldPath + '/';
    const nextExpanded: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(expanded)) {
      if (k === oldPath) {
        nextExpanded[newPath] = v;
      } else if (k.startsWith(prefix)) {
        nextExpanded[newPath + k.slice(oldPath.length)] = v;
      } else {
        nextExpanded[k] = v;
      }
    }
    expanded = nextExpanded;

    const nextChildren: Record<string, FsEntry[]> = {};
    for (const [k, v] of Object.entries(childrenMap)) {
      if (k === oldPath) {
        nextChildren[newPath] = v;
      } else if (k.startsWith(prefix)) {
        nextChildren[newPath + k.slice(oldPath.length)] = v;
      } else {
        nextChildren[k] = v;
      }
    }
    childrenMap = nextChildren;
  }

  async function performMove(entry: FsEntry, targetDir: string) {
    if (!session || !canDropInto(entry, targetDir)) return;
    const oldPath = entry.path;
    const srcDir = parentDir(oldPath);
    actionError = null;
    try {
      const newPath = await moveEntry(session, oldPath, targetDir);
      if (newPath === oldPath) return;
      if (entry.isDir) {
        remapMovedFolderState(oldPath, newPath);
      }
      if (targetDir !== rootPath && !expanded[targetDir]) {
        expanded = { ...expanded, [targetDir]: true };
      }
      onFileRenamed(oldPath, newPath);
      await loadDirEntries(srcDir);
      if (targetDir !== srcDir) {
        await loadDirEntries(targetDir);
      }
    } catch (e) {
      actionError = e instanceof Error ? e.message : String(e);
    }
  }

  function handleDragStart(e: DragEvent, entry: FsEntry) {
    if (vmStatus !== 'ready' || renamingPath === entry.path || confirmingDelete === entry.path) {
      e.preventDefault();
      return;
    }
    draggedEntry = entry;
    dropTargetDir = null;
    actionError = null;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData(DRAG_MIME, entry.path);
      e.dataTransfer.setData('text/plain', entry.path);
    }
  }

  function handleDragEnd() {
    clearDragState();
  }

  function handleRowDragOver(e: DragEvent, rowEntry: FsEntry) {
    if (!draggedEntry) return;
    const targetDir = rowEntry.isDir ? rowEntry.path : parentDir(rowEntry.path);
    e.preventDefault();
    e.stopPropagation();
    if (canDropInto(draggedEntry, targetDir)) {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      dropTargetDir = targetDir;
      if (rowEntry.isDir) {
        scheduleAutoExpand(rowEntry.path);
      } else {
        clearAutoExpand();
      }
    } else {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
      dropTargetDir = null;
      clearAutoExpand();
    }
  }

  function handleRowDrop(e: DragEvent, rowEntry: FsEntry) {
    if (!draggedEntry) return;
    e.preventDefault();
    e.stopPropagation();
    const entry = draggedEntry;
    const targetDir = rowEntry.isDir ? rowEntry.path : parentDir(rowEntry.path);
    clearDragState();
    void performMove(entry, targetDir);
  }

  function handleRootDragOver(e: DragEvent) {
    if (!draggedEntry) return;
    e.preventDefault();
    clearAutoExpand();
    if (canDropInto(draggedEntry, rootPath)) {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      dropTargetDir = rootPath;
    } else {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
      dropTargetDir = null;
    }
  }

  function handleRootDragLeave(e: DragEvent) {
    const current = e.currentTarget as HTMLElement | null;
    const related = e.relatedTarget as Node | null;
    if (current && related && current.contains(related)) return;
    if (dropTargetDir) {
      dropTargetDir = null;
    }
    clearAutoExpand();
  }

  function handleRootDrop(e: DragEvent) {
    if (!draggedEntry) return;
    e.preventDefault();
    const entry = draggedEntry;
    clearDragState();
    void performMove(entry, rootPath);
  }
</script>

<aside class="explorer" aria-label="File explorer">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={['explorer-header', { 'drop-target-root': dropTargetDir === rootPath && Boolean(draggedEntry) }]}
    ondragover={handleRootDragOver}
    ondragleave={handleRootDragLeave}
    ondrop={handleRootDrop}
  >
    <div class="header-left">
      <button class="back-btn" onclick={onBackToProjects} title="Back to Projects" aria-label="Back to Projects">
        <RoundAltArrowLeftIcon size={16} color="#ffffff" />
      </button>
      <span class="project-title" title={rootPath}>{projectName}</span>
    </div>
    <div class="header-actions">
      <button
        class="icon-btn"
        onclick={() => startCreate('file', rootPath, 0)}
        disabled={vmStatus !== 'ready'}
        title="New File"
        aria-label="New File"
      >
        <FileAddIcon size={16} color="#ffffff" />
      </button>
      <button
        class="icon-btn"
        onclick={() => startCreate('folder', rootPath, 0)}
        disabled={vmStatus !== 'ready'}
        title="New Folder"
        aria-label="New Folder"
      >
        <AddFolderIcon size={16} color="#ffffff" />
      </button>
      <button
        class="icon-btn"
        onclick={handleRefreshClick}
        disabled={vmStatus !== 'ready'}
        title="Refresh Explorer"
        aria-label="Refresh Explorer"
      >
        <span class="refresh-icon" style={`transform: rotate(${refreshTurns * 360}deg)`}>
          <RefreshCircleIcon size={16} color="#ffffff" />
        </span>
      </button>
    </div>
  </div>

  {#if actionError}
    <div class="explorer-error">
      <span>{actionError}</span>
      <button onclick={() => (actionError = null)}>×</button>
    </div>
  {/if}

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={['tree-scroll', { 'drop-target-root': dropTargetDir === rootPath && Boolean(draggedEntry) }]}
    ondragover={handleRootDragOver}
    ondragleave={handleRootDragLeave}
    ondrop={handleRootDrop}
  >
    {#if vmStatus === 'booting'}
      <div class="tree-message">Waiting for Debian VM...</div>
    {:else if rootError}
      <div class="tree-message error">
        <p>{rootError}</p>
        <button class="retry-btn" onclick={() => loadDirEntries(rootPath)}>Retry</button>
      </div>
    {:else if loadingDirs[rootPath] && !childrenMap[rootPath]}
      <div class="tree-message">Loading files...</div>
    {:else}
      {#if pendingCreate && pendingCreate.parentPath === rootPath}
        <div class="tree-row input-row" style={`padding-left: 10px`}>
          <span class="kind-dot">{pendingCreate.kind === 'folder' ? '▸' : '·'}</span>
          <input
            {@attach focusEl}
            class="inline-input"
            bind:value={createInput}
            placeholder={pendingCreate.kind === 'folder' ? 'folder name' : 'file name'}
            onkeydown={(e) => {
              if (e.key === 'Enter') void submitCreate();
              if (e.key === 'Escape') pendingCreate = null;
            }}
            onblur={() => (pendingCreate = null)}
          />
        </div>
      {/if}

      {#if rows.length === 0 && !pendingCreate}
        <div class="tree-message">Empty project folder.</div>
      {:else}
        {#each rows as row (row.entry.path)}
          {const entry = $derived(row.entry)}
          {const isActive = $derived(activeFilePath === entry.path)}
          {const isExpanded = $derived(Boolean(expanded[entry.path]))}
          {const isDragging = $derived(draggedEntry?.path === entry.path)}
          {const isDropTarget = $derived(Boolean(draggedEntry) && entry.isDir && dropTargetDir === entry.path)}
          {const isDropParent = $derived(
            Boolean(draggedEntry) &&
              dropTargetDir !== null &&
              dropTargetDir !== rootPath &&
              !entry.isDir &&
              parentDir(entry.path) === dropTargetDir
          )}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class={[
              'tree-row',
              {
                active: isActive,
                dragging: isDragging,
                'drop-target': isDropTarget,
                'drop-parent': isDropParent,
              },
            ]}
            style={`padding-left: ${10 + row.depth * 14}px`}
            draggable={vmStatus === 'ready' && renamingPath !== entry.path && confirmingDelete !== entry.path}
            ondragstart={(e) => handleDragStart(e, entry)}
            ondragend={handleDragEnd}
            ondragover={(e) => handleRowDragOver(e, entry)}
            ondrop={(e) => handleRowDrop(e, entry)}
          >
            {#if renamingPath === entry.path}
              <input
                {@attach focusEl}
                class="inline-input"
                bind:value={renameInput}
                onkeydown={(e) => {
                  if (e.key === 'Enter') void submitRename(entry);
                  if (e.key === 'Escape') renamingPath = null;
                }}
                onblur={() => (renamingPath = null)}
              />
            {:else}
              <button
                class="row-main"
                onclick={() => (entry.isDir ? toggleDir(entry) : onOpenFile(entry.path))}
                title={entry.path}
              >
                {#if entry.isDir}
                  <span class={['chevron', { open: isExpanded }]}>▸</span>
                  <span class="entry-icon folder" aria-hidden="true">
                    <FolderIcon size={14} color="currentColor" />
                  </span>
                {:else}
                  {const deviconClass = $derived(getFileDevicon(entry.name))}
                  <span class="chevron-spacer"></span>
                  {#if deviconClass}
                    <i class={`entry-devicon ${deviconClass}`} aria-hidden="true"></i>
                  {:else}
                    <span class="entry-icon file" aria-hidden="true">
                      <FileIcon size={14} color="currentColor" />
                    </span>
                  {/if}
                {/if}
                <span class="entry-name">{entry.name}</span>
              </button>

              <div class="row-actions">
                {#if confirmingDelete === entry.path}
                  <button
                    class="action-pill danger"
                    onclick={() => confirmDeleteEntry(entry)}
                    title="Confirm delete"
                  >
                    Del
                  </button>
                  <button
                    class="action-pill"
                    onclick={() => (confirmingDelete = null)}
                    title="Cancel"
                  >
                    No
                  </button>
                {:else}
                  {#if entry.isDir}
                    <button
                      class="mini-btn"
                      onclick={() => startCreate('file', entry.path, row.depth + 1)}
                      title="New File inside folder"
                    >
                      +
                    </button>
                  {/if}
                  <button
                    class="mini-btn"
                    onclick={() => startRename(entry)}
                    title="Rename"
                  >
                    ✎
                  </button>
                  <button
                    class="mini-btn danger"
                    onclick={() => (confirmingDelete = entry.path)}
                    title="Delete"
                  >
                    ×
                  </button>
                {/if}
              </div>
            {/if}
          </div>

          {#if pendingCreate && pendingCreate.parentPath === entry.path}
            <div class="tree-row input-row" style={`padding-left: ${10 + (row.depth + 1) * 14}px`}>
              <span class="kind-dot">{pendingCreate.kind === 'folder' ? '▸' : '·'}</span>
              <input
                {@attach focusEl}
                class="inline-input"
                bind:value={createInput}
                placeholder={pendingCreate.kind === 'folder' ? 'folder name' : 'file name'}
                onkeydown={(e) => {
                  if (e.key === 'Enter') void submitCreate();
                  if (e.key === 'Escape') pendingCreate = null;
                }}
                onblur={() => (pendingCreate = null)}
              />
            </div>
          {/if}
        {/each}
      {/if}
    {/if}
  </div>
</aside>

<style>
  .explorer {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: #ffffff0d;
    border-radius: 16px;
    overflow: hidden;
    user-select: none;
  }

  .explorer-header {
    padding: 8px 8px 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-shrink: 0;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex: 1;
  }

  .back-btn,
  .icon-btn {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    opacity: 0.85;
    flex-shrink: 0;
    transition: opacity 0.15s ease;
  }

  .refresh-icon {
    width: 16px;
    height: 16px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .back-btn:hover,
  .icon-btn:hover:not(:disabled) {
    opacity: 1;
  }

  .icon-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .project-title {
    flex: 1;
    min-width: 0;
    font-family: 'Allo', var(--font-ui);
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    color: #ffffff;
    opacity: 0.8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .explorer-error {
    padding: 6px 8px;
    background: #f8514918;
    border-bottom: 1px solid #f8514944;
    color: var(--danger);
    font-size: 11px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .tree-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 4px 0 12px;
  }

  .tree-message {
    padding: 12px;
    color: var(--muted);
    font-size: 12px;
  }

  .tree-message.error {
    color: var(--danger);
  }

  .retry-btn {
    margin-top: 6px;
    padding: 3px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--fg);
    font-size: 11px;
  }

  .tree-row {
    height: 24px;
    margin: 0 4px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    padding-right: 6px;
    gap: 4px;
    transition: background 0.1s ease;
  }

  .tree-row:hover {
    background: rgba(255, 255, 255, 0.06);
  }

  .tree-row.active {
    background: rgba(255, 255, 255, 0.1);
  }

  .tree-row.dragging {
    opacity: 0.45;
  }

  .tree-row.drop-target {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  .tree-row.drop-parent {
    background: color-mix(in srgb, var(--accent) 9%, transparent);
  }

  .tree-scroll.drop-target-root {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .explorer-header.drop-target-root {
    background: color-mix(in srgb, var(--accent) 12%, var(--sidebar-bg));
    border-bottom-color: var(--accent);
  }

  .row-main {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
  }

  .chevron,
  .chevron-spacer {
    width: 10px;
    flex-shrink: 0;
    font-size: 10px;
    color: var(--muted);
    display: inline-block;
    text-align: center;
    transition: transform 0.1s ease;
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .entry-icon.folder {
    width: 14px;
    height: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: rgba(255, 255, 255, 0.8);
  }

  .entry-icon.file {
    width: 14px;
    height: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: rgba(255, 255, 255, 0.55);
  }

  .entry-devicon {
    width: 14px;
    height: 14px;
    font-size: 13px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .entry-name {
    font-size: 12.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row-actions {
    display: none;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .tree-row:hover .row-actions,
  .tree-row:focus-within .row-actions {
    display: flex;
  }

  .mini-btn {
    width: 18px;
    height: 18px;
    border-radius: 3px;
    color: var(--muted);
    font-size: 12px;
    line-height: 1;
    display: grid;
    place-items: center;
  }

  .mini-btn:hover {
    background: var(--header-bg);
    color: var(--fg);
  }

  .mini-btn.danger:hover {
    color: var(--danger);
  }

  .action-pill {
    font-size: 10px;
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--header-bg);
    color: var(--fg);
  }

  .action-pill.danger {
    background: #da3633;
    color: #fff;
  }

  .input-row {
    gap: 6px;
  }

  .kind-dot {
    color: var(--muted);
    font-size: 11px;
    width: 10px;
    text-align: center;
  }

  .inline-input {
    flex: 1;
    min-width: 0;
    height: 20px;
    padding: 0 5px;
    background: var(--bg);
    border: 1px solid var(--accent);
    border-radius: 3px;
    font-size: 12px;
    outline: none;
  }
</style>
