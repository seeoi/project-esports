<script lang="ts">
  import { app } from '../lib/state.svelte.js';
  import { take, takeSettings } from '../lib/take.svelte.js';

  const obs = $derived(app.obs);
  const ready = $derived(obs.status === 'connected' && !!obs.preview);
</script>

<div class="panel">
  <span class="label">TRANSITION</span>

  <label class="field">
    <span>Cut after</span>
    <input type="number" min="0" max="10000" step="10" bind:value={takeSettings.cutAfterMs} />
    <span>ms</span>
  </label>

  <button class="take" onclick={take} disabled={!ready || takeSettings.busy} title="Space">TAKE</button>

  <div class="mono info">
    {#if obs.lastTakeMs !== null}OBS cut in {obs.lastTakeMs} ms{:else}Space = TAKE{/if}
  </div>
  {#if obs.status === 'connected' && !obs.cutTransition}
    <div class="warn">No "Cut" transition in this OBS scene collection.</div>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 26px;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
  }
  .field input {
    width: 80px;
  }
  .take {
    background: var(--program);
    border: 0;
    color: #fff;
    font-weight: 800;
    font-size: 18px;
    letter-spacing: 0.08em;
    padding: 18px 0;
    border-radius: var(--radius);
  }
  .take:hover:not(:disabled) {
    filter: brightness(1.1);
  }
  .info {
    text-align: center;
  }
  .warn {
    color: var(--warn);
    font-size: 12px;
  }
</style>
