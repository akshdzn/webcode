<script lang="ts">
  import RefreshCircleIcon from '@solar-icons/svelte/bold/refresh-circle';
  import FolderIcon from '@solar-icons/svelte/bold-duotone/folder';
  import TrashBinTrashIcon from '@solar-icons/svelte/bold/trash-bin-trash';
  import { PROJECTS_ROOT, validateEntryName, type FsEntry } from '../fs';

  interface Props {
    projects: FsEntry[];
    loading: boolean;
    vmStatus: 'booting' | 'ready' | 'exited' | 'error';
    error: string | null;
    onOpen: (name: string) => void;
    onCreate: (name: string) => Promise<void>;
    onDelete: (name: string) => Promise<void>;
    onRefresh: () => void;
  }

  let {
    projects,
    loading,
    vmStatus,
    error,
    onOpen,
    onCreate,
    onDelete,
    onRefresh,
  }: Props = $props();

  let newName = $state('');
  let creating = $state(false);
  let formError = $state<string | null>(null);
  let confirmDelete = $state<string | null>(null);
  let deleting = $state<string | null>(null);
  let refreshTurns = $state(0);

  const isReady = $derived(vmStatus === 'ready');

  function handleRefreshClick() {
    if (!isReady || loading) return;
    refreshTurns += 1;
    onRefresh();
  }

  async function handleCreate(e: SubmitEvent) {
    e.preventDefault();
    if (!isReady) return;
    formError = null;
    const trimmed = newName.trim();
    const validationErr = validateEntryName(trimmed);
    if (validationErr) {
      formError = validationErr;
      return;
    }
    if (projects.some((p) => p.name === trimmed)) {
      formError = `Project "${trimmed}" already exists`;
      return;
    }

    creating = true;
    try {
      await onCreate(trimmed);
      newName = '';
    } catch (err) {
      formError = err instanceof Error ? err.message : String(err);
    } finally {
      creating = false;
    }
  }

  async function handleDelete(name: string) {
    deleting = name;
    formError = null;
    try {
      await onDelete(name);
      if (confirmDelete === name) confirmDelete = null;
    } catch (err) {
      formError = err instanceof Error ? err.message : String(err);
    } finally {
      deleting = null;
    }
  }
</script>

<div class="home-panel">
  <header class="home-header">
    <div class="brand">
      <h1 class="brand-name">WEBCODE</h1>
      <span class="brand-version">v0.1</span>
    </div>
    <button
      class="refresh-btn"
      onclick={handleRefreshClick}
      disabled={!isReady || loading}
      title="Refresh projects"
      aria-label="Refresh projects"
    >
      <span class="refresh-icon" style={`transform: rotate(${refreshTurns * 360}deg)`}>
        <RefreshCircleIcon size={24} color="#ffffff" />
      </span>
    </button>
  </header>

  <form class="create-form" onsubmit={handleCreate}>
    <input
      type="text"
      bind:value={newName}
      placeholder={isReady ? 'New project name' : ''}
      disabled={!isReady || creating}
      aria-label="New project name"
    />
    <button
      type="submit"
      class="create-btn"
      disabled={!isReady || creating || !newName.trim()}
    >
      {creating ? '...' : 'CREATE'}
    </button>
  </form>

  {#if formError}
    <div class="inline-error">{formError}</div>
  {/if}
  {#if error}
    <div class="inline-error">{error}</div>
  {/if}

  <div class="panel-body">
    {#if vmStatus === 'booting'}
      <div class="status-note">
        <span class="spinner"></span>
        <span>Booting Debian VM...</span>
      </div>
    {:else if vmStatus === 'error'}
      <div class="status-note error">
        <span>VM failed to boot. Check the terminal for details.</span>
      </div>
    {:else if vmStatus === 'exited'}
      <div class="status-note error">
        <span>Debian VM has exited. Reload the page to restart.</span>
      </div>
    {:else if loading && projects.length === 0}
      <div class="status-note">
        <span class="spinner"></span>
        <span>Loading projects...</span>
      </div>
    {:else if projects.length > 0}
      <ul class="project-list" aria-label="Projects">
        {#each projects as project, i (project.path)}
          <li class="project-row" style={`--i: ${Math.min(i, 15)}`}>
            <button class="project-open" onclick={() => onOpen(project.name)}>
              <span class="folder-icon" aria-hidden="true">
                <FolderIcon size={18} color="#ffffff" />
              </span>
              <span class="project-name">{project.name}</span>
              <span class="project-path">{project.path}</span>
            </button>

            <div class="project-actions">
              {#if confirmDelete === project.name}
                <span class="confirm-label">Delete?</span>
                <button
                  class="action-pill danger"
                  disabled={deleting === project.name}
                  onclick={() => handleDelete(project.name)}
                >
                  {deleting === project.name ? '...' : 'Yes'}
                </button>
                <button
                  class="action-pill"
                  disabled={deleting === project.name}
                  onclick={() => (confirmDelete = null)}
                >
                  No
                </button>
              {:else}
                <button
                  class="icon-btn delete-btn"
                  onclick={() => (confirmDelete = project.name)}
                  title={`Delete ${project.name}`}
                  aria-label={`Delete ${project.name}`}
                >
                  <TrashBinTrashIcon size={16} color="currentColor" />
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty-hint">
        <span>No projects yet in <code>{PROJECTS_ROOT}</code></span>
      </div>
    {/if}
  </div>
</div>

<style>
  .home-panel {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 20px;
    background: #ffffff0d;
    border-radius: 16px;
    overflow: hidden;
    font-family: 'Allo', var(--font-ui);
  }

  .home-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 24px;
    flex-shrink: 0;
  }

  .brand {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    gap: 4px;
  }

  .brand-name {
    font-family: 'Allo', var(--font-ui);
    font-weight: 800;
    font-size: 20px;
    line-height: 1;
    color: #ffffff;
    letter-spacing: 0;
  }

  .brand-version {
    opacity: 0.5;
    font-family: 'Allo', var(--font-ui);
    font-weight: 800;
    font-size: 10px;
    line-height: 1;
    color: #ffffff;
  }

  .refresh-btn {
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    color: #ffffff;
    transition: opacity 0.15s ease;
  }

  .refresh-icon {
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .refresh-btn:hover:not(:disabled) {
    opacity: 0.8;
  }

  .refresh-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .create-form {
    margin-top: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    flex-shrink: 0;
  }

  .create-form input {
    flex: 1;
    min-width: 0;
    height: 36px;
    padding: 0 14px;
    background: #ffffff0d;
    border: 1px solid transparent;
    border-radius: 12px;
    color: #ffffff;
    font-family: 'Allo', var(--font-ui);
    font-size: 14px;
    outline: none;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .create-form input::placeholder {
    color: rgba(255, 255, 255, 0.35);
  }

  .create-form input:focus {
    border-color: rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
  }

  .create-form input:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }

  .create-btn {
    min-width: 112px;
    height: 36px;
    padding: 8px 25px 9px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: #ff0051;
    border-radius: 36px;
    font-family: 'Allo', var(--font-ui);
    font-weight: 600;
    font-size: 16px;
    line-height: 1;
    color: #ffffff;
    white-space: nowrap;
    flex-shrink: 0;
    transition: filter 0.15s ease, opacity 0.15s ease, transform 0.1s ease;
  }

  .create-btn:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  .create-btn:active:not(:disabled) {
    transform: scale(0.98);
  }

  .create-btn:disabled {
    opacity: 1;
    cursor: not-allowed;
  }

  .inline-error {
    margin-top: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(255, 0, 81, 0.12);
    color: #ff6b93;
    font-size: 12px;
    flex-shrink: 0;
  }

  .panel-body {
    flex: 1;
    min-height: 0;
    margin-top: 16px;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
  }

  .project-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .project-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-radius: 12px;
    padding-right: 8px;
    transition: background 0.12s ease;
    animation: project-slide-in 0.48s cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(var(--i, 0) * 55ms);
  }

  @keyframes project-slide-in {
    from {
      opacity: 0;
      transform: translate3d(-24px, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .project-row {
      animation: none;
    }
  }

  @media (max-width: 768px) {
    .panel-body {
      padding-bottom: 72px;
    }
  }

  .project-row:hover {
    background: #ffffff0d;
  }

  .project-open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    text-align: left;
  }

  .folder-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    opacity: 0.85;
  }

  .project-name {
    font-weight: 600;
    font-size: 14px;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .project-path {
    margin-left: auto;
    color: rgba(255, 255, 255, 0.35);
    font-family: var(--font-mono);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-left: 10px;
  }

  .project-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: rgba(255, 255, 255, 0.45);
    transition: color 0.12s ease, background 0.12s ease;
  }

  .delete-btn:hover:not(:disabled) {
    color: #ff0051;
    background: rgba(255, 0, 81, 0.12);
  }

  .confirm-label {
    font-size: 12px;
    color: #ff6b93;
    margin-right: 2px;
  }

  .action-pill {
    height: 24px;
    padding: 0 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    background: #ffffff14;
    color: rgba(255, 255, 255, 0.85);
  }

  .action-pill:hover:not(:disabled) {
    background: #ffffff24;
  }

  .action-pill.danger {
    background: #ff0051;
    color: #ffffff;
  }

  .status-note,
  .empty-hint {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 12px;
    color: rgba(255, 255, 255, 0.5);
    font-size: 13px;
  }

  .status-note.error {
    color: #ff6b93;
    background: rgba(255, 0, 81, 0.1);
  }

  .empty-hint code {
    font-family: var(--font-mono);
    color: rgba(255, 255, 255, 0.75);
    font-size: 12px;
  }

  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid rgba(255, 255, 255, 0.15);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    flex-shrink: 0;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
