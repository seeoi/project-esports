<script lang="ts">
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';

  const obs = $derived(app.obs);
</script>

<section>
  <div class="label">SCENES</div>
  {#if obs.status !== 'connected'}
    <p class="hint">Connect OBS to see your scenes.</p>
  {:else}
    <div class="grid">
      {#each obs.scenes as name (name)}
        <button
          class="scene"
          class:pgm={name === obs.program}
          class:pvw={name === obs.preview}
          onclick={() => run('obs.setPreview', { scene: name })}
        >
          <span class="name">{name}</span>
          {#if name === obs.program}<span class="badge pgm">PGM</span>{/if}
          {#if name === obs.preview}<span class="badge pvw">PVW</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  section {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 12px 14px;
    overflow: auto;
  }
  .hint {
    color: var(--muted);
    margin: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 10px;
  }
  .scene {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 64px;
    padding: 10px 12px;
    text-align: left;
    border-width: 2px;
  }
  .name {
    flex: 1;
    font-weight: 600;
  }
  .scene.pvw {
    border-color: var(--preview);
  }
  .scene.pgm {
    border-color: var(--program);
  }
  .badge {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 2px 6px;
    border-radius: 5px;
    color: #fff;
  }
  .badge.pgm {
    background: var(--program);
  }
  .badge.pvw {
    background: var(--preview);
  }
</style>
