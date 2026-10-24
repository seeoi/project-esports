<script lang="ts">
  import type { SceneSet } from '@project-esports/shared';
  import { run } from '../lib/commands.js';

  /** Edit an existing set, or create one when `set` is null. */
  let { set, onclose }: { set: SceneSet | null; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let name = $state(set?.name ?? '');
  // svelte-ignore state_referenced_locally
  let short = $state(set?.short ?? '');
  // svelte-ignore state_referenced_locally
  let color = $state(set?.color ?? '#7C5CFF');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (set) await run('scenes.updateSet', { id: set.id, name, short, color });
    else await run('scenes.createSet', { name, short: short || undefined, color });
    onclose();
  }

  async function remove() {
    if (!set) return;
    await run('scenes.deleteSet', { id: set.id });
    onclose();
  }
</script>

<form class="editor" onsubmit={save}>
  <span class="label">{set ? 'EDIT SET' : 'NEW SET'}</span>
  <input bind:value={name} placeholder="Game name" maxlength="40" required aria-label="Set name" />
  <div class="row">
    <input bind:value={short} placeholder="Tab (e.g. LOL)" maxlength="4" aria-label="Short name" />
    <input type="color" bind:value={color} aria-label="Set color" />
  </div>
  <div class="row">
    <button type="submit" class="primary">{set ? 'Save' : 'Create'}</button>
    <button type="button" onclick={onclose}>Cancel</button>
    {#if set}<button type="button" class="danger" onclick={remove}>Delete set</button>{/if}
  </div>
  {#if set}<p class="hint">Deleting a set never deletes OBS scenes.</p>{/if}
</form>

<style>
  .editor {
    position: absolute;
    z-index: 6;
    top: 34px;
    left: 0;
    width: 280px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: 10px;
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
  }
  .row {
    display: flex;
    gap: 6px;
  }
  .row input:first-child {
    flex: 1;
    min-width: 0;
  }
  input[type='color'] {
    width: 48px;
    padding: 2px;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .danger {
    margin-left: auto;
    color: #ff8a8a;
  }
  .hint {
    margin: 0;
    font-size: 11px;
    color: var(--muted);
  }
</style>
