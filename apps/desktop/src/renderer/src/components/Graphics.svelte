<script lang="ts">
  import { CLIENT_ROLES, graphicTokens, MAX_GRAPHIC_PLAYERS, type GraphicDef } from '@project-esports/shared';
  import { assetUrl } from '../lib/assets.js';
  import { run } from '../lib/commands.js';
  import { openEditor } from '../lib/editor.svelte.js';
  import { openMenu } from '../lib/menu.svelte.js';
  import { app } from '../lib/state.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import TransitionThumb from './TransitionThumb.svelte';

  const graphics = $derived(app.graphics);
  const people = $derived(app.people);
  const theme = $derived(app.transitions.theme);
  const layerOnline = $derived((app.system.clients[CLIENT_ROLES.graphicsLayer] ?? 0) > 0);
  /** The same values the graphic will show on air, so the previews are the real thing. */
  const tokens = $derived(graphicTokens(people, app.score, graphics.context, theme));

  const slots = $derived(
    Array.from({ length: MAX_GRAPHIC_PLAYERS }, (_, i) => graphics.context.players[i] ?? ''),
  );
  /** Players of the two schools first: those are the ones a graphic is usually about. */
  const choices = $derived.by(() => {
    const own = new Set([graphics.context.schoolA, graphics.context.schoolB].filter(Boolean));
    const mine = people.players.filter((p) => own.has(p.schoolId));
    const rest = people.players.filter((p) => !own.has(p.schoolId));
    return [...mine, ...rest];
  });
  const schoolShort = (id: string) => people.schools.find((s) => s.id === id)?.short ?? '';

  function setPlayer(index: number, id: string) {
    const players = slots.slice();
    players[index] = id;
    // Blanks at the end are dropped, so $p1…$pN stay in the order shown here.
    while (players.length && !players[players.length - 1]) players.pop();
    void run('graphics.setContext', { players: players.filter(Boolean) });
  }

  function graphicMenu(e: MouseEvent, def: GraphicDef) {
    openMenu(e, [
      {
        name: 'Show it',
        icon: '▶',
        disabled: !layerOnline,
        run: () => run('graphics.show', { id: def.id }),
      },
      {
        name: 'Send it away',
        icon: '⏹',
        disabled: graphics.showing?.id !== def.id,
        run: () => run('graphics.hide', { id: def.id }),
      },
      { separator: true },
      {
        name: def.builtIn ? 'Open (makes a copy)' : 'Edit',
        icon: '✎',
        run: () => openEditor(def.id, 'graphic'),
      },
      { name: 'Duplicate', icon: '⧉', run: () => run('graphics.duplicate', { id: def.id }) },
      { separator: true },
      {
        name: def.builtIn ? 'Comes with the app: can not be deleted' : 'Delete',
        icon: '✕',
        danger: !def.builtIn,
        disabled: def.builtIn,
        run: () => {
          if (confirm(`Delete "${def.name}"?`)) void run('graphics.delete', { id: def.id });
        },
      },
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

<div class="graphics">
  <aside class="who">
    <div class="head">
      <span class="label">WHO IS IT ABOUT</span>
    </div>
    <p class="hint">A design says “player 1”, not a name. Pick who that is here and every graphic follows.</p>

    {#each [['schoolA', 'Our school'] as const, ['schoolB', 'The other school'] as const] as [key, label] (key)}
      <label
        >{label}
        <select
          value={graphics.context[key] ?? ''}
          onchange={(e) => run('graphics.setContext', { [key]: e.currentTarget.value || null })}
        >
          <option value="">Nobody</option>
          {#each people.schools as s (s.id)}<option value={s.id}>{s.short} · {s.name}</option>{/each}
        </select>
      </label>
    {/each}

    <span class="label">PLAYERS</span>
    {#each slots as id, i (i)}
      <label class="slot">
        <span class="n">{i + 1}</span>
        <select value={id} onchange={(e) => setPlayer(i, e.currentTarget.value)}>
          <option value="">—</option>
          {#each choices as p (p.id)}
            <option value={p.id}
              >{p.handle}{schoolShort(p.schoolId) ? ` · ${schoolShort(p.schoolId)}` : ''}</option
            >
          {/each}
        </select>
        {#if people.players.find((p) => p.id === id)?.photo}
          <img class="face" src={assetUrl(people.players.find((p) => p.id === id)!.photo!)} alt="" />
        {:else if id}
          <span class="face none" title="This player has no photo yet">?</span>
        {/if}
      </label>
    {/each}

    {#if !people.players.length}
      <p class="hint">
        No players yet. Add your schools and players in Teams, with their photos, and they turn up here.
      </p>
    {/if}
  </aside>

  <main>
    <div class="head">
      <span class="label">GRAPHICS</span>
      <button onclick={() => openEditor(null, 'graphic')}>+ New</button>
      <span class="spacer"></span>
      {#if app.obs.status === 'connected'}
        {#if layerOnline}
          <span class="chip ok" title="The graphics layer is running in OBS">
            ● Layer in OBS
            <button
              class="fix"
              title="Put it back on top of every scene and reload it"
              aria-label="Put the graphics layer back on top"
              onclick={install}>⟳</button
            >
          </span>
        {:else}
          <button class="chip warn" onclick={install} title="Adds a source on top of every scene"
            >Layer not in OBS · Install</button
          >
        {/if}
      {/if}
      {#if graphics.showing}
        <button class="danger" onclick={() => run('graphics.hide', {})}>Send away what is on screen</button>
      {/if}
    </div>

    <div class="grid">
      {#each graphics.library as def (def.id)}
        {@const live = graphics.showing?.id === def.id}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="card" class:live oncontextmenu={(e) => graphicMenu(e, def)}>
          <button
            class="pick"
            title={layerOnline ? 'Show it over the picture' : 'Install the graphics layer in OBS first'}
            disabled={!layerOnline}
            onclick={() => run(live ? 'graphics.hide' : 'graphics.show', { id: def.id })}
          >
            <TransitionThumb {def} {theme} {tokens} placeholders width={236} />
          </button>
          <div class="foot">
            <span class="name" title={def.name}>{def.name}</span>
            {#if live}<span class="on-air">ON SCREEN</span>{/if}
            <span class="spacer"></span>
            <button
              title={def.builtIn ? 'Open (comes with the app: makes a copy to edit)' : 'Edit'}
              aria-label="Edit"
              onclick={() => openEditor(def.id, 'graphic')}>✎</button
            >
          </div>
        </div>
      {/each}
    </div>
  </main>
</div>

<style>
  .graphics {
    flex: 1;
    display: grid;
    grid-template-columns: 260px minmax(0, 1fr);
    min-height: 0;
    overflow: hidden;
  }
  .who {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    overflow-y: auto;
    background: var(--panel);
    border-right: 1px solid var(--line);
  }
  main {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 10px;
    overflow-y: auto;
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
  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 1.45;
    color: var(--muted);
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11px;
    color: var(--muted);
  }
  select {
    padding: 4px 6px;
    font-size: 12px;
    min-width: 0;
  }
  .slot {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }
  .slot select {
    flex: 1;
  }
  .slot .n {
    width: 16px;
    text-align: center;
    font-weight: 800;
    color: var(--text);
  }
  .face {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    object-fit: cover;
    background: var(--panel-2);
  }
  .face.none {
    display: grid;
    place-items: center;
    font-size: 11px;
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
    gap: 10px;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 6px;
    border-radius: 10px;
    background: var(--panel);
    border: 1px solid var(--line);
  }
  .card.live {
    border-color: var(--program);
    box-shadow: 0 0 0 1px var(--program) inset;
  }
  .pick {
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }
  .pick:disabled {
    cursor: default;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .name {
    font-size: 12px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .on-air {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 1px 5px;
    border-radius: 6px;
    background: var(--program);
    color: #fff;
  }
  .foot button {
    padding: 2px 6px;
    font-size: 11px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    font-size: 11px;
    border-radius: 7px;
    background: var(--panel-2);
  }
  .chip.ok {
    color: var(--ok);
  }
  .chip.warn {
    color: var(--warn);
    border: 1px solid var(--warn);
  }
  .fix {
    padding: 0 4px;
    font-size: 11px;
    background: none;
    border-color: transparent;
    color: inherit;
  }
  .danger {
    color: var(--program);
  }
</style>
