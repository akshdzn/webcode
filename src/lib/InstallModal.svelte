<script lang="ts">
  import { buildInstallCommandPreview, type RunnerSpec } from './runner';

  interface Props {
    open: boolean;
    spec: RunnerSpec | null;
    fileName: string;
    onCancel: () => void;
    onConfirm: () => void;
  }

  let { open, spec, fileName, onCancel, onConfirm }: Props = $props();

  function handleWindowKeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  }

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget) {
      onCancel();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if open && spec}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" onclick={handleBackdropClick}>
    <div
      class="modal-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-modal-title"
    >
      <div class="modal-header">
        <h2 id="install-modal-title">Install {spec.label} runtime?</h2>
        <button class="close-btn" onclick={onCancel} aria-label="Close modal">×</button>
      </div>

      <div class="modal-body">
        <p>
          Running <code>{fileName}</code> requires <code>{spec.binary}</code>, which is not
          installed in your Debian environment yet.
        </p>

        <div class="section">
          <div class="section-label">Packages to install</div>
          <div class="pkg-list">
            {#each spec.packages as pkg (pkg)}
              <span class="pkg-badge">{pkg}</span>
            {/each}
          </div>
        </div>

        <div class="section">
          <div class="section-label">Command</div>
          <pre class="cmd-preview">{buildInstallCommandPreview(spec)}</pre>
        </div>

        <p class="hint">
          Installation output will appear in the Terminal. Once complete, your file will run
          automatically.
        </p>
      </div>

      <div class="modal-footer">
        <button class="btn-secondary" onclick={onCancel}>Cancel</button>
        <button class="btn-primary" onclick={onConfirm}>Install &amp; Run</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.62);
    backdrop-filter: blur(2px);
    padding: 20px;
  }

  .modal-card {
    width: 100%;
    max-width: 460px;
    background: var(--sidebar-bg);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
    overflow: hidden;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    border-bottom: 1px solid var(--border);
    background: var(--header-bg);
  }

  .modal-header h2 {
    font-size: 14.5px;
    font-weight: 600;
    color: var(--fg);
  }

  .close-btn {
    width: 24px;
    height: 24px;
    border-radius: 4px;
    color: var(--muted);
    font-size: 18px;
    display: grid;
    place-items: center;
  }

  .close-btn:hover {
    background: var(--hover);
    color: var(--fg);
  }

  .modal-body {
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: var(--fg);
    font-size: 13px;
  }

  .modal-body p {
    line-height: 1.5;
  }

  .modal-body code {
    font-family: var(--font-mono);
    font-size: 12px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--header-bg);
    border: 1px solid var(--border);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .section-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }

  .pkg-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .pkg-badge {
    font-family: var(--font-mono);
    font-size: 12px;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(88, 166, 255, 0.12);
    border: 1px solid rgba(88, 166, 255, 0.35);
    color: var(--accent);
  }

  .cmd-preview {
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.45;
    padding: 10px 12px;
    border-radius: 6px;
    background: var(--bg);
    border: 1px solid var(--border);
    color: var(--fg);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .hint {
    font-size: 12px;
    color: var(--muted);
  }

  .modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid var(--border);
    background: var(--header-bg);
  }

  .btn-secondary,
  .btn-primary {
    height: 30px;
    padding: 0 14px;
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 500;
  }

  .btn-secondary {
    border: 1px solid var(--border);
    color: var(--fg);
    background: transparent;
  }

  .btn-secondary:hover {
    background: var(--hover);
  }

  .btn-primary {
    background: #238636;
    border: 1px solid rgba(240, 246, 252, 0.1);
    color: #fff;
  }

  .btn-primary:hover {
    background: #2ea043;
  }
</style>
