<script lang="ts">
  import { CLIENT_ROLES, graphicTokens, type GraphicDef } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { openEditor } from '../lib/editor.svelte.js';
  import { openMenu } from '../lib/menu.svelte.js';
  import { goTo } from '../lib/screen.svelte.js';
  import { app } from '../lib/state.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import TransitionThumb from './TransitionThumb.svelte';

  const graphics = $derived(app.graphics);
  const theme = $derived(app.transitions.theme);
  const layerOnline = $derived((app.system.clients[CLIENT_ROLES.graphicsLayer] ?? 0) > 0);
  const tokens = $derived(graphicTokens(app.people, app.score, graphics.context, theme));
  const showing = $derived(graphics.showing);

  /** Rehearse: the graphic runs in the app only, so nothing reaches the stream. */
  let rehearsing = $state<GraphicDef | null>(null);

  function graphicMenu(e: MouseEvent, def: GraphicDef) {
    openMenu(e, [
      { name: 'Rehearse here', icon: '👁', run: () => (rehearsing = def) },
      {
        name: showing?.id === def.id ? 'Send it away' : 'Show it',
        icon: showing?.id === def.id ? '⏹' : '▶',
        disabled: !layerOnline,
        run: () => run(showing?.id === def.id ? 'graphics.hide' : 'graphics.show', { id: def.id }),
      },
      { separator: true },
      {
        name: def.builtIn ? 'Open (makes a copy)' : 'Edit',
        icon: '✎',
        run: () => openEditor(def.id, 'graphic'),
      },
      { name: 'All the graphics…', icon: '✦', run: () => goTo('graphics') },
    ]);
  }

  async function install() {
    const r = await run('graphics.installLayer');
    if (r) {
      toast(
        r.addedToScenes.length
          ? `Graphics layer added on top of ${r.addedToScenes.length} scene(s).`
          : 'Graphics layer is in every scene, on top and reloaded.',
      );
    }
  }
</script>

<div class="bar">
  <div class="head">
    <span class="label">GRAPHICS</span>
    {#if app.obs.status === 'connected' && !layerOnline}
      <button class="warn" onclick={install} title="Adds the graphics layer on top of every scene"
        >Not in OBS · Install</button
      >
    {/if}
    {#if showing}
      <button class="away" onclick={() => run('graphics.hide', {})}>⏹ Take it off</button>
    {/if}
    <span class="spacer"></span>
    <button class="more" title="Who they are about, and building them" onclick={() => goTo('graphics')}
      >Edit ✦</button
    >
  </div>

  <div class="row">
    {#each graphics.library as def (def.id)}
      {@const live = showing?.id === def.id}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="item" class:live oncontextmenu={(e) => graphicMenu(e, def)}>
        <button
          class="pick"
          title={layerOnline
            ? live
              ? 'Take it off the screen'
              : 'Put it on screen'
            : 'Install the graphics layer in OBS first'}
          disabled={!layerOnline}
          onclick={() => run(live ? 'graphics.hide' : 'graphics.show', { id: def.id })}
        >
          <TransitionThumb {def} {theme} {tokens} placeholders width={104} />
        </button>
        <span class="name" title={def.name}>{def.name}</span>
        <button
          class="eye"
          title="Rehearse it here, without putting it on air"
          onclick={() => (rehearsing = def)}>👁</button
        >
      </div>
    {/each}
    {#if !graphics.library.length}
      <span class="hint">Nothing yet — build one in Graphics.</span>
    {/if}
  </div>
</div>

{#if rehearsing}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div class="scrim" onclick={() => (rehearsing = null)}>
    <div class="rehearse">
      <span class="label">REHEARSING · {rehearsing.name} · not on air</span>
      <TransitionThumb def={rehearsing} {theme} {tokens} placeholders rolling width={760} />
      <span class="hint">It keeps running here · click anywhere to close</span>
    </div>
  </div>
{/if}

<style>
  .bar {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--panel);
    border: 1px solid var(--line);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .label {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.12em;
    color: var(--muted);
  }
  .spacer {
    flex: 1;
  }
  .row {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding-bottom: 2px;
  }
  .item {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 4px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: var(--panel-2);
  }
  .item.live {
    border-color: var(--program);
  }
  .pick {
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }
  .pick:disabled {
    cursor: default;
    opacity: 0.55;
  }
  .name {
    max-width: 104px;
    font-size: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .eye {
    position: absolute;
    right: 4px;
    top: 4px;
    padding: 0 4px;
    font-size: 11px;
    background: rgb(0 0 0 / 0.55);
    border-color: transparent;
  }
  .warn {
    padding: 1px 7px;
    font-size: 11px;
    color: var(--warn);
    border: 1px solid var(--warn);
    border-radius: 7px;
  }
  .away {
    padding: 1px 7px;
    font-size: 11px;
    color: #fff;
    background: var(--program);
    border-color: transparent;
    border-radius: 7px;
  }
  .more {
    padding: 1px 7px;
    font-size: 11px;
  }
  .hint {
    font-size: 11px;
    color: var(--muted);
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.6);
  }
  .rehearse {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    padding: 14px;
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--line-2);
  }
</style>
