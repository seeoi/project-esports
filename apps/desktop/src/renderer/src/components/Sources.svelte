<script lang="ts">
  import {
    DB_MAX,
    DB_MIN,
    kindFor,
    SOURCE_TYPES,
    type SourceItem,
    type SourceType,
  } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';
  import SourceProps from './SourceProps.svelte';

  const obs = $derived(app.obs);
  const sources = $derived(app.sources);
  const connected = $derived(obs.status === 'connected');
  /** Only what this OBS can really make. */
  const canAdd = $derived(SOURCE_TYPES.filter((t) => t.type !== 'scene' && kindFor(t.type, sources.kinds)));

  /**
   * The pick is kept by name, not by scene-item id: adding or reordering in OBS gives items new
   * ids, and the panel should stay on the source the operator just picked.
   */
  let picked = $state<string | null>(null);
  let adding = $state(false);
  let renaming = $state<number | null>(null);
  const current = $derived(sources.items.find((i) => i.name === picked) ?? null);
  const selected = $derived(current?.id ?? null);

  /** A small icon per kind of source: the list is read at a glance, never by reading words. */
  const ICON: Record<SourceType, string> = {
    screen: '🖥',
    window: '🗔',
    game: '🎮',
    camera: '📷',
    ndi: '📡',
    video: '▶',
    image: '🖼',
    text: 'T',
    mic: '🎙',
    desktopAudio: '🔊',
    web: '◍',
    scene: '▦',
    other: '◇',
  };

  async function add(type: SourceType) {
    adding = false;
    const made = await run('sources.add', { type });
    if (made) picked = made.name;
  }

  function startRename(item: SourceItem) {
    renaming = item.id;
  }

  async function finishRename(item: SourceItem, name: string) {
    renaming = null;
    const clean = name.trim();
    if (!clean || clean === item.name) return;
    await run('sources.rename', { id: item.id, name: clean });
    picked = clean; // if OBS refused it, the error is shown and the pick simply finds nothing
  }

  async function remove(item: SourceItem) {
    if (!confirm(`Take "${item.name}" out of ${sources.scene}?`)) return;
    await run('sources.remove', { id: item.id });
  }

  const dbLabel = (db: number) => (db <= DB_MIN ? '−∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`);
</script>

<section class="sources">
  <div class="head">
    <span class="label">SOURCES</span>
    {#if connected}
      <div class="follow" role="group" aria-label="Which scene">
        <button
          class:on={sources.follow === 'preview'}
          title="The sources of the scene in preview"
          onclick={() => run('sources.watch', { follow: 'preview' })}>PVW</button
        >
        <button
          class:on={sources.follow === 'program'}
          title="The sources of the scene on air"
          onclick={() => run('sources.watch', { follow: 'program' })}>PGM</button
        >
      </div>
      <button class="add" disabled={!sources.scene} onclick={() => (adding = !adding)}>+ Add</button>
    {/if}
  </div>

  {#if !connected}
    <p class="hint">Connect OBS to see what is in your scenes.</p>
  {:else}
    <div class="scene mono" title="The scene these sources belong to">{sources.scene ?? '—'}</div>

    {#if adding}
      <div class="menu">
        {#each canAdd as t (t.type)}
          <button class="pick" onclick={() => add(t.type)}>
            <span class="ico">{ICON[t.type]}</span>
            <span class="who"><b>{t.name}</b><small>{t.hint}</small></span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="list">
      {#each sources.items as item (item.id)}
        <div class="row" class:on={item.id === selected} class:off={!item.enabled}>
          <button
            class="eye"
            title={item.enabled ? 'Hide it' : 'Show it'}
            aria-label={item.enabled ? 'Hide ' + item.name : 'Show ' + item.name}
            onclick={() => run('sources.setEnabled', { id: item.id, enabled: !item.enabled })}
            >{item.enabled ? '◉' : '◌'}</button
          >
          <span class="ico" title={item.kind}>{ICON[item.type]}</span>
          {#if renaming === item.id}
            <!-- svelte-ignore a11y_autofocus -->
            <input
              class="rename"
              value={item.name}
              autofocus
              onblur={(e) => finishRename(item, e.currentTarget.value)}
              onkeydown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') renaming = null;
              }}
            />
          {:else}
            <button
              class="name"
              title="{item.name} · double-click to rename"
              onclick={() => (picked = item.name)}
              ondblclick={() => startRename(item)}>{item.name}</button
            >
          {/if}
          <span class="ops">
            {#if item.audio}
              <button
                class="mute"
                class:muted={item.audio.muted}
                title={item.audio.muted ? 'Muted' : `${dbLabel(item.audio.db)} dB`}
                aria-label={item.audio.muted ? 'Unmute ' + item.name : 'Mute ' + item.name}
                onclick={() => run('sources.setAudio', { name: item.name, muted: !item.audio?.muted })}
                >{item.audio.muted ? '🔇' : '🔊'}</button
              >
            {/if}
            <button
              title="Bring forward"
              disabled={item.locked}
              onclick={() => run('sources.move', { id: item.id, by: 1 })}>↑</button
            >
            <button
              title="Send back"
              disabled={item.locked}
              onclick={() => run('sources.move', { id: item.id, by: -1 })}>↓</button
            >
            <button
              class:locked={item.locked}
              title={item.locked ? 'Locked in OBS' : 'Lock it'}
              onclick={() => run('sources.setLocked', { id: item.id, locked: !item.locked })}
              >{item.locked ? '🔒' : '🔓'}</button
            >
            <button title="Take it out of this scene" onclick={() => remove(item)}>✕</button>
          </span>
        </div>

        {#if item.audio && item.id === selected}
          <label class="volume">
            <input
              type="range"
              min={DB_MIN}
              max={DB_MAX}
              step="0.5"
              value={item.audio.db}
              aria-label="Volume of {item.name}"
              onchange={(e) => run('sources.setAudio', { name: item.name, db: +e.currentTarget.value })}
            />
            <span class="mono">{dbLabel(item.audio.db)} dB</span>
          </label>
        {/if}
      {/each}

      {#if !sources.items.length}
        <p class="hint">{sources.busy ? 'Reading the scene…' : 'This scene is empty. Press + Add.'}</p>
      {/if}
    </div>

    {#if current}
      <SourceProps item={current} />
    {/if}
  {/if}
</section>

<style>
  .sources {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    min-height: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 22px;
  }
  .head .label {
    flex: 1;
  }
  .follow {
    display: flex;
    gap: 2px;
  }
  .follow button,
  .add {
    padding: 2px 7px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .follow button.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel-2));
  }
  .scene {
    padding: 4px 8px;
    border-radius: 6px;
    background: var(--panel-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .menu {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-height: 260px;
    overflow: auto;
    padding: 4px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: 8px;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 7px;
    border-color: transparent;
    background: none;
    text-align: left;
  }
  .pick:hover {
    background: var(--panel-2);
  }
  .who {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .who small {
    font-size: 10px;
    color: var(--muted);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    overflow: auto;
    min-height: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 0 4px;
    height: 30px;
    border-radius: 7px;
    background: var(--panel-2);
    border: 1px solid transparent;
  }
  .row.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel-2));
  }
  .row.off .name,
  .row.off .ico {
    opacity: 0.45;
  }
  .ico {
    width: 18px;
    text-align: center;
    font-size: 12px;
  }
  .name {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rename {
    flex: 1;
    min-width: 0;
    padding: 2px 5px;
    font-size: 12px;
  }
  .eye,
  .ops button {
    padding: 0 4px;
    font-size: 11px;
    line-height: 20px;
    border-color: transparent;
    background: none;
    color: var(--muted);
  }
  .eye {
    color: var(--preview);
  }
  .row.off .eye {
    color: var(--muted);
  }
  .ops {
    display: flex;
    gap: 1px;
    opacity: 0.35;
  }
  .row:hover .ops,
  .row.on .ops {
    opacity: 1;
  }
  .ops .mute.muted {
    color: var(--warn);
    opacity: 1;
  }
  .ops .locked {
    color: var(--warn);
    opacity: 1;
  }
  .volume {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px 6px;
  }
  .volume input {
    flex: 1;
    padding: 0;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
