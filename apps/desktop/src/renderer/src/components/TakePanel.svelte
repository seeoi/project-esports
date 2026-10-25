<script lang="ts">
  import { CLIENT_ROLES, scaleTransition } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { openEditor } from '../lib/editor.svelte.js';
  import { openMenu } from '../lib/menu.svelte.js';
  import { app } from '../lib/state.svelte.js';
  import { take, takeState } from '../lib/take.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import TransitionSettings from './TransitionSettings.svelte';
  import TransitionThumb from './TransitionThumb.svelte';

  const obs = $derived(app.obs);
  const tr = $derived(app.transitions);
  const ready = $derived(obs.status === 'connected' && !!obs.preview);
  const layerOnline = $derived((app.system.clients[CLIENT_ROLES.transitionLayer] ?? 0) > 0);
  const sceneOwn = $derived(obs.preview ? tr.sceneTransitions[obs.preview] : undefined);
  const nextDef = $derived(tr.library.find((t) => t.id === (sceneOwn ?? tr.selectedId)));
  const next = $derived(nextDef && scaleTransition(nextDef, tr.pace));
  const delay = $derived(
    tr.obsDelay.auto ? (tr.obsDelay.measuredMs ?? tr.obsDelay.manualMs) : tr.obsDelay.manualMs,
  );
  let showSettings = $state(false);

  /** Right-click a transition: open it, copy it, make it the default, delete it. */
  function transitionMenu(e: MouseEvent, def: (typeof tr.library)[number]) {
    openMenu(e, [
      { name: 'Use for TAKE', icon: '⚡', run: () => run('transitions.select', { id: def.id }) },
      {
        name: 'Play it in OBS',
        icon: '▶',
        disabled: !layerOnline || def.durationMs === 0,
        run: () => run('transitions.test', { id: def.id }),
      },
      { separator: true },
      { name: def.builtIn ? 'Open (makes a copy)' : 'Edit', icon: '✎', run: () => openEditor(def.id) },
      { name: 'Duplicate', icon: '⧉', run: () => run('transitions.duplicate', { id: def.id }) },
      { separator: true },
      {
        name: def.builtIn ? 'Built-in: can not be deleted' : 'Delete',
        icon: '✕',
        danger: !def.builtIn,
        disabled: def.builtIn,
        run: () => {
          if (confirm(`Delete "${def.name}"?`)) void run('transitions.delete', { id: def.id });
        },
      },
    ]);
  }

  async function install() {
    const r = await run('transitions.installLayer');
    if (r) {
      toast(
        r.addedToScenes.length
          ? `Transition layer added on top of ${r.addedToScenes.length} scene(s).`
          : 'Transition layer is in every scene, on top and reloaded.',
      );
    }
  }
</script>

<div class="panel">
  <div class="head">
    <span class="label">TRANSITION</span>
    <button class="icon" title="New transition" onclick={() => openEditor(null)}>+</button>
    <button class="icon" title="Transition settings" onclick={() => (showSettings = !showSettings)}>⚙</button>
  </div>

  {#if obs.status === 'connected'}
    {#if layerOnline}
      <div class="chip ok" title="The transition layer is running in OBS">
        ● Layer in OBS
        <button
          class="fix"
          title="Put it back on top of every scene and reload it (do this if a transition looked like a plain cut)"
          aria-label="Put the transition layer back on top"
          onclick={install}>⟳</button
        >
      </div>
    {:else}
      <button class="chip warn" onclick={install} title="Adds a browser source on top of every scene"
        >Layer not in OBS · Install</button
      >
    {/if}
  {/if}

  {#if showSettings}
    <TransitionSettings />
  {:else}
    <div class="grid">
      {#each tr.library as def (def.id)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="item"
          class:selected={def.id === tr.selectedId}
          oncontextmenu={(e) => transitionMenu(e, def)}
        >
          <button class="pick" onclick={() => run('transitions.select', { id: def.id })} title={def.name}>
            <TransitionThumb def={scaleTransition(def, tr.pace)} theme={tr.theme} width={74} />
            <span class="name">{def.name}</span>
          </button>
          <span class="tools">
            {#if def.durationMs > 0}
              <button
                title="Play in OBS without switching scenes"
                disabled={!layerOnline}
                onclick={() => run('transitions.test', { id: def.id })}>▶</button
              >
            {/if}
            <button
              title={def.builtIn ? 'Open (built-in: makes a copy to edit)' : 'Edit'}
              onclick={() => openEditor(def.id)}>✎</button
            >
          </span>
        </div>
      {/each}
    </div>
  {/if}

  <button class="take" onclick={take} disabled={!ready || takeState.busy || tr.running} title="Space">
    TAKE
    {#if next}<small>{next.name}{sceneOwn ? ' · scene' : ''}</small>{/if}
  </button>

  <div class="mono info">
    {#if next && next.durationMs > 0}
      cut at {next.cutMs} ms · OBS delay {delay} ms{tr.obsDelay.auto ? ' (auto)' : ''}
    {/if}
    {#if obs.lastTakeMs !== null}<br />last cut {obs.lastTakeMs} ms{/if}
  </div>
  {#if obs.status === 'connected' && !obs.cutTransition}
    <div class="warn-text">No "Cut" transition in this OBS scene collection.</div>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 22px;
  }
  .head .label {
    flex: 1;
  }
  .icon {
    padding: 0 6px;
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 15px;
  }
  .chip {
    font-size: 11px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 6px;
    text-align: center;
  }
  .chip.ok {
    color: var(--preview);
    background: color-mix(in srgb, var(--preview) 12%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .fix {
    padding: 0 5px;
    font-size: 11px;
    line-height: 18px;
    border-color: transparent;
    background: rgb(0 0 0 / 0.25);
    color: inherit;
  }
  .chip.warn {
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 50%, transparent);
    background: color-mix(in srgb, var(--warn) 10%, transparent);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  .item {
    position: relative;
    border-radius: 8px;
    outline: 2px solid transparent;
  }
  .item.selected {
    outline-color: var(--accent);
  }
  .pick {
    width: 100%;
    padding: 3px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
    border-color: var(--line);
  }
  .name {
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .tools {
    position: absolute;
    top: 5px;
    right: 5px;
    display: flex;
    gap: 2px;
    opacity: 0;
  }
  .tools button {
    padding: 0 4px;
    font-size: 9px;
    background: rgb(0 0 0 / 0.6);
    border-color: transparent;
  }
  .item:hover .tools,
  .item:focus-within .tools {
    opacity: 1;
  }
  .take {
    background: var(--program);
    border: 0;
    color: #fff;
    font-weight: 800;
    font-size: 18px;
    letter-spacing: 0.08em;
    padding: 12px 0 10px;
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .take small {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    opacity: 0.85;
  }
  .take:hover:not(:disabled) {
    filter: brightness(1.1);
  }
  .info {
    text-align: center;
    line-height: 1.5;
  }
  .warn-text {
    color: var(--warn);
    font-size: 12px;
  }
</style>
