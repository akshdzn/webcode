<script lang="ts">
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

  async function handleCreate(e: SubmitEvent) {
    e.preventDefault();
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

<div class="start-page">
  <div class="start-inner">
    <header class="start-header">
      <div class="brand">
        <span class="brand-mark">&gt;_</span>
        <div>
          <h1>webcode</h1>
          <p class="subtitle">Debian Linux IDE in the browser · <code>{PROJECTS_ROOT}</code></p>
        </div>
      </div>
      <button
        class="btn-ghost"
        onclick={onRefresh}
        disabled={vmStatus !== 'ready' || loading}
        title="Refresh projects"
      >
        Refresh
      </button>
    </header>

    {#if vmStatus === 'booting'}
      <div class="state-card">
        <span class="spinner"></span>
        <span>Waiting for Debian VM to boot...</span>
      </div>
    {:else if vmStatus === 'error'}
      <div class="state-card error">
        <span>VM failed to boot. Check the terminal panel below for details.</span>
      </div>
    {:else if vmStatus === 'exited'}
      <div class="state-card error">
        <span>Debian VM has exited. Reload the page to restart.</span>
      </div>
    {:else}
      <form class="create-form" onsubmit={handleCreate}>
        <input
          type="text"
          bind:value={newName}
          placeholder="New project name (e.g. my-app)"
          disabled={creating}
          aria-label="New project name"
        />
        <button type="submit" class="btn-primary" disabled={creating || !newName.trim()}>
          {creating ? 'Creating...' : 'Create Project'}
        </button>
      </form>

      {#if formError}
        <div class="inline-error">{formError}</div>
      {/if}
      {#if error}
        <div class="inline-error">{error}</div>
      {/if}

      <section class="projects-section">
        <div class="section-label">
          <span>PROJECTS</span>
          <span class="count">{projects.length}</span>
        </div>

        {#if loading && projects.length === 0}
          <div class="state-card">
            <span class="spinner"></span>
            <span>Loading projects...</span>
          </div>
        {:else if projects.length === 0}
          <div class="empty-projects">
            <p>No projects yet.</p>
            <p class="hint">Create a project above to create a folder inside <code>{PROJECTS_ROOT}</code>.</p>
          </div>
        {:else}
          <ul class="project-list">
            {#each projects as project (project.path)}
              <li class="project-row">
                <button class="project-open" onclick={() => onOpen(project.name)}>
                  <svg class="folder-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <path d="M1.75 2A1.75 1.75 0 0 0 0 3.75v8.5C0 13.216.784 14 1.75 14h12.5A1.75 1.75 0 0 0 16 12.25v-6.5A1.75 1.75 0 0 0 14.25 4H7.5L6.29 2.79A1.75 1.75 0 0 0 5.05 2H1.75Z" />
                  </svg>
                  <span class="project-name">{project.name}</span>
                  <span class="project-path">{project.path}</span>
                </button>

                <div class="project-actions">
                  {#if confirmDelete === project.name}
                    <span class="confirm-label">Delete?</span>
                    <button
                      class="btn-danger-sm"
                      disabled={deleting === project.name}
                      onclick={() => handleDelete(project.name)}
                    >
                      {deleting === project.name ? '...' : 'Yes'}
                    </button>
                    <button
                      class="btn-ghost-sm"
                      disabled={deleting === project.name}
                      onclick={() => (confirmDelete = null)}
                    >
                      No
                    </button>
                  {:else}
                    <button
                      class="btn-ghost-sm delete-btn"
                      onclick={() => (confirmDelete = project.name)}
                      title={`Delete ${project.name}`}
                    >
                      Delete
                    </button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .start-page {
    width: 100%;
    height: 100%;
    overflow-y: auto;
    background: var(--bg);
    display: flex;
    justify-content: center;
    padding: 48px 24px 32px;
  }

  .start-inner {
    width: 100%;
    max-width: 680px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .start-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .brand-mark {
    width: 40px;
    height: 40px;
    border-radius: 8px;
    background: var(--header-bg);
    border: 1px solid var(--border);
    color: var(--prompt);
    font-family: var(--font-mono);
    font-weight: 700;
    font-size: 16px;
    display: grid;
    place-items: center;
  }

  h1 {
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }

  .subtitle {
    color: var(--muted);
    font-size: 13px;
    margin-top: 2px;
  }

  .subtitle code,
  .hint code {
    font-family: var(--font-mono);
    color: var(--fg);
    background: var(--header-bg);
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 12px;
  }

  .create-form {
    display: flex;
    gap: 8px;
  }

  .create-form input {
    flex: 1;
    height: 36px;
    padding: 0 12px;
    background: var(--sidebar-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    outline: none;
  }

  .create-form input:focus {
    border-color: var(--accent);
  }

  .btn-primary {
    height: 36px;
    padding: 0 16px;
    border-radius: 6px;
    background: #238636;
    color: #fff;
    font-weight: 500;
  }

  .btn-primary:hover:not(:disabled) {
    background: #2ea043;
  }

  .btn-ghost {
    height: 30px;
    padding: 0 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    color: var(--fg);
  }

  .btn-ghost:hover:not(:disabled) {
    background: var(--hover);
  }

  .btn-ghost-sm,
  .btn-danger-sm {
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 12px;
  }

  .btn-ghost-sm {
    color: var(--muted);
    border: 1px solid transparent;
  }

  .btn-ghost-sm:hover:not(:disabled) {
    background: var(--header-bg);
    color: var(--fg);
    border-color: var(--border);
  }

  .delete-btn:hover:not(:disabled) {
    color: var(--danger);
  }

  .btn-danger-sm {
    background: #da3633;
    color: #fff;
  }

  .btn-danger-sm:hover:not(:disabled) {
    background: #f85149;
  }

  .inline-error {
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid #f8514955;
    background: #f8514915;
    color: var(--danger);
    font-size: 12px;
  }

  .projects-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .section-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--muted);
    padding: 0 2px;
  }

  .count {
    background: var(--header-bg);
    border: 1px solid var(--border);
    padding: 0 6px;
    border-radius: 999px;
    font-size: 11px;
  }

  .project-list {
    list-style: none;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    background: var(--sidebar-bg);
  }

  .project-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--border);
    padding-right: 10px;
  }

  .project-row:last-child {
    border-bottom: none;
  }

  .project-row:hover {
    background: var(--hover);
  }

  .project-open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px 14px;
    text-align: left;
  }

  .folder-icon {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    color: var(--accent);
  }

  .project-name {
    font-weight: 500;
    color: var(--fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .project-path {
    margin-left: auto;
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-left: 12px;
  }

  .project-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .confirm-label {
    font-size: 12px;
    color: var(--danger);
  }

  .state-card,
  .empty-projects {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 18px 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--sidebar-bg);
    color: var(--muted);
  }

  .empty-projects {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .empty-projects p {
    color: var(--fg);
  }

  .empty-projects .hint {
    color: var(--muted);
    font-size: 12px;
  }

  .state-card.error {
    color: var(--danger);
    border-color: #f8514955;
    background: #f8514912;
  }

  .spinner {
    width: 14px;
    height: 14px;
    border: 2px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
