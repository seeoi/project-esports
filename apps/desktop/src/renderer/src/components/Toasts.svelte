<script lang="ts">
  import { dismiss, toasts } from '../lib/toasts.svelte.js';
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each toasts as t (t.id)}
    <button class="toast {t.kind}" onclick={() => dismiss(t.id)}>{t.text}</button>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    right: 16px;
    bottom: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 440px;
    z-index: 10;
  }
  .toast {
    text-align: left;
    background: var(--panel-2);
    border: 1px solid var(--line-2);
    border-left: 4px solid var(--accent);
    padding: 10px 14px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.4);
  }
  .toast.error {
    border-left-color: var(--warn);
  }
</style>
