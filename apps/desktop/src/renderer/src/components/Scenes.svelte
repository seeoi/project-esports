<script lang="ts">
  import { PIN_COLORS, type PinColor, type SceneSet } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';
  import SceneCard from './SceneCard.svelte';
  import SetEditor from './SetEditor.svelte';

  const obs = $derived(app.obs);
  const sc = $derived(app.scenes);
  const existing = $derived(new Set(obs.scenes));
  const activeSet = $derived(sc.sets.find((s) => s.id === sc.activeSetId) ?? null);

  // Only scenes that still exist in OBS, filtered by pin.
  const show = (list: string[]) =>
    list.filter((n) => existing.has(n) && (!sc.pinFilter || sc.pins[n] === sc.pinFilter));

  const always = $derived(show(sc.always));
  const setScenes = $derived(activeSet ? show(activeSet.scenes) : show(obs.scenes));
  const unsorted = $derived(
    show(obs.scenes.filter((n) => !sc.always.includes(n) && !sc.sets.some((s) => s.scenes.includes(n)))),
  );
  let showUnsorted = $state(true);

  // Editor: null = closed, 'new' = create, otherwise the set being edited.
  let editing: SceneSet | 'new' | null = $state(null);

  // Ask the core for previews of what is on screen only (none while the app is minimized).
  let hidden = $state(document.hidden);
  const watched = $derived(
    hidden || obs.status !== 'connected'
      ? []
      : [...new Set([...always, ...setScenes, ...(activeSet && showUnsorted ? unsorted : [])])],
  );
  let lastWatched = '';
  $effect(() => {
    const key = JSON.stringify(watched);
    if (key === lastWatched) return;
    lastWatched = key;
    void run('scenes.watchPreviews', { scenes: watched });
  });

  const pinColors = Object.entries(PIN_COLORS) as Array<[PinColor, string]>;
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<section>
  <div class="bar">
    <span class="label">SCENES</span>
    <div class="tabs">
      {#each sc.sets as set (set.id)}
        <button
          class="tab"
          class:active={set.id === sc.activeSetId}
          style:--c={set.color}
          title="{set.name} · double-click to edit"
          onclick={() => run('scenes.selectSet', { id: set.id })}
          ondblclick={() => (editing = set)}>{set.short}</button
        >
      {/each}
      <button
        class="tab"
        class:active={sc.activeSetId === null}
        onclick={() => run('scenes.selectSet', { id: null })}
        title="Every OBS scene">ALL</button
      >
      <button class="tab add" title="New set" onclick={() => (editing = 'new')}>+</button>
      {#if editing}
        <SetEditor set={editing === 'new' ? null : editing} onclose={() => (editing = null)} />
      {/if}
    </div>
    <span class="spacer"></span>
    <div class="pins" title="Show only pinned scenes">
      {#each pinColors as [color, hex] (color)}
        <button
          class="pin"
          class:on={sc.pinFilter === color}
          style:background={hex}
          aria-label="Show {color} pins"
          onclick={() => run('scenes.setPinFilter', { color: sc.pinFilter === color ? null : color })}
        ></button>
      {/each}
    </div>
  </div>

  {#if obs.status !== 'connected'}
    <p class="hint">Connect OBS to see your scenes.</p>
  {:else}
    <div class="rows">
      <div class="row">
        <div class="row-label"><span class="dot always"></span>ALWAYS HERE</div>
        {#if always.length}
          <div class="grid">
            {#each always as name (name)}<SceneCard {name} />{/each}
          </div>
        {:else}
          <p class="hint">General scenes for every game (Starting soon, BRB, Bracket…): ⋯ → Always here.</p>
        {/if}
      </div>

      <div class="row">
        <div class="row-label">
          {#if activeSet}
            <span class="dot" style:background={activeSet.color}></span>{activeSet.name.toUpperCase()}
          {:else}
            ALL OBS SCENES
          {/if}
        </div>
        {#if setScenes.length}
          <div class="grid">
            {#each setScenes as name (name)}<SceneCard {name} />{/each}
          </div>
        {:else if activeSet}
          <p class="hint">No scenes in {activeSet.name} yet: open ⋯ on a scene and tick {activeSet.name}.</p>
        {/if}
      </div>

      {#if activeSet && unsorted.length}
        <div class="row">
          <button class="row-label toggle" onclick={() => (showUnsorted = !showUnsorted)}>
            {showUnsorted ? '▾' : '▸'} NOT IN ANY SET ({unsorted.length})
          </button>
          {#if showUnsorted}
            <div class="grid">
              {#each unsorted as name (name)}<SceneCard {name} />{/each}
            </div>
          {/if}
        </div>
      {/if}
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
    padding: 10px 14px 14px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .tabs {
    position: relative;
    display: flex;
    gap: 4px;
  }
  .tab {
    --c: var(--muted);
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: var(--muted);
    border-color: var(--line-2);
  }
  .tab.active {
    color: #fff;
    background: color-mix(in srgb, var(--c) 35%, var(--panel-2));
    border-color: var(--c);
  }
  .tab.add {
    font-weight: 400;
  }
  .spacer {
    flex: 1;
  }
  .pins {
    display: flex;
    gap: 6px;
  }
  .pin {
    width: 16px;
    height: 16px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid transparent;
    opacity: 0.55;
  }
  .pin.on {
    opacity: 1;
    border-color: #fff;
  }
  .rows {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-right: 4px;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row-label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    color: var(--muted);
  }
  .toggle {
    align-self: flex-start;
    border: 0;
    background: none;
    padding: 0;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .dot.always {
    background: var(--text);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 10px;
  }
  .hint {
    color: var(--muted);
    margin: 0;
    font-size: 13px;
  }
</style>
