<script lang="ts">
  import { ALWAYS_SET_ID, PIN_COLORS, type PinColor } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { openMenu } from '../lib/menu.svelte.js';
  import { previews } from '../lib/previews.svelte.js';
  import { app } from '../lib/state.svelte.js';

  let { name }: { name: string } = $props();

  const obs = $derived(app.obs);
  const tr = $derived(app.transitions);
  const sc = $derived(app.scenes);
  const pin = $derived(sc.pins[name]);
  const own = $derived(tr.sceneTransitions[name]);
  const inAlways = $derived(sc.always.includes(name));
  let menuOpen = $state(false);
  let menuPos = $state({ left: 0, top: 'auto', bottom: 'auto' });
  let card: HTMLDivElement;

  const MENU_W = 220;
  const MENU_H = 320;

  /** Float the menu next to the ⋯ button, opening upward when there is no room below. */
  function toggleMenu(e: MouseEvent) {
    if (menuOpen) {
      menuOpen = false;
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const left = Math.min(Math.max(8, r.right - MENU_W), window.innerWidth - MENU_W - 8);
    menuPos =
      r.bottom + MENU_H > window.innerHeight
        ? { left, top: 'auto', bottom: `${window.innerHeight - r.top + 4}px` }
        : { left, top: `${r.bottom + 4}px`, bottom: 'auto' };
    menuOpen = true;
  }

  const pinColors = Object.entries(PIN_COLORS) as Array<[PinColor, string]>;

  function member(setId: string, on: boolean) {
    void run('scenes.setMembership', { scene: name, setId, member: on });
  }

  function onWindowClick(e: MouseEvent) {
    if (menuOpen && !card.contains(e.target as Node)) menuOpen = false;
  }
</script>

<svelte:window onclick={onWindowClick} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="card"
  class:pgm={name === obs.program}
  class:pvw={name === obs.preview}
  bind:this={card}
  oncontextmenu={(e) =>
    openMenu(e, [
      { name: 'Send to preview', icon: '▶', run: () => run('obs.setPreview', { scene: name }) },
      { name: 'Duplicate scene', icon: '⧉', run: () => run('scenes.duplicate', { scene: name }) },
      { separator: true },
      {
        name: inAlways ? 'Out of ALWAYS HERE' : 'Into ALWAYS HERE',
        icon: '●',
        run: () => member(ALWAYS_SET_ID, !inAlways),
      },
      ...sc.sets.map((set) => ({
        name: `${set.scenes.includes(name) ? 'Out of' : 'Into'} ${set.name}`,
        icon: '◆',
        run: () => member(set.id, !set.scenes.includes(name)),
      })),
    ])}
>
  <button class="shot" onclick={() => run('obs.setPreview', { scene: name })} title="Send to preview">
    {#if previews[name]}
      <img src={previews[name]} alt="" draggable="false" />
    {:else}
      <span class="placeholder">{name}</span>
    {/if}
    <span class="badges">
      {#if name === obs.program}<span class="badge pgm">PGM</span>{/if}
      {#if name === obs.preview}<span class="badge pvw">PVW</span>{/if}
    </span>
    {#if pin}<span class="pin" style:background={PIN_COLORS[pin]}></span>{/if}
  </button>

  <div class="foot">
    <span class="name" title={name}>{name}</span>
    <button class="more" aria-label="Scene options" onclick={toggleMenu}>⋯</button>
  </div>

  <select
    class="own"
    class:set={!!own}
    value={own ?? ''}
    onchange={(e) =>
      run('transitions.setSceneTransition', { scene: name, id: e.currentTarget.value || null })}
    title="Transition used every time this scene goes live"
    aria-label="Transition for {name}"
  >
    <option value="">⚡ Default transition</option>
    {#each tr.library as t (t.id)}<option value={t.id}>⚡ {t.name}</option>{/each}
  </select>

  {#if menuOpen}
    <div
      class="menu"
      role="menu"
      style:left="{menuPos.left}px"
      style:top={menuPos.top}
      style:bottom={menuPos.bottom}
      style:width="{MENU_W}px"
    >
      <span class="label">IN SETS</span>
      <label
        ><input
          type="checkbox"
          checked={inAlways}
          onchange={(e) => member(ALWAYS_SET_ID, e.currentTarget.checked)}
        /> Always here</label
      >
      {#each sc.sets as set (set.id)}
        <label>
          <input
            type="checkbox"
            checked={set.scenes.includes(name)}
            onchange={(e) => member(set.id, e.currentTarget.checked)}
          />
          <span class="dot" style:background={set.color}></span>{set.name}
        </label>
      {/each}

      <span class="label">PIN</span>
      <div class="pins">
        {#each pinColors as [color, hex] (color)}
          <button
            class="pinbtn"
            class:on={pin === color}
            style:background={hex}
            aria-label="Pin {color}"
            onclick={() => run('scenes.pin', { scene: name, color: pin === color ? null : color })}
          ></button>
        {/each}
      </div>

      <button
        class="action"
        onclick={() => {
          menuOpen = false;
          void run('scenes.duplicate', { scene: name });
        }}>Duplicate scene</button
      >
    </div>
  {/if}
</div>

<style>
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    background: var(--panel-2);
    border: 2px solid var(--line-2);
    border-radius: 9px;
    min-width: 0;
  }
  .card.pvw {
    border-color: var(--preview);
  }
  .card.pgm {
    border-color: var(--program);
  }
  .shot {
    position: relative;
    aspect-ratio: 16 / 9;
    padding: 0;
    border: 0;
    border-radius: 7px 7px 0 0;
    overflow: hidden;
    background: #000;
  }
  .shot img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .placeholder {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--muted);
    font-size: 12px;
    padding: 6px;
  }
  .badges {
    position: absolute;
    left: 6px;
    top: 6px;
    display: flex;
    gap: 4px;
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
  .pin {
    position: absolute;
    right: 7px;
    top: 7px;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    box-shadow: 0 0 0 2px rgb(0 0 0 / 0.5);
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 4px 4px 10px;
  }
  .name {
    flex: 1;
    font-weight: 600;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .more {
    padding: 0 8px;
    border: 0;
    background: none;
    font-size: 16px;
    line-height: 1;
    color: var(--muted);
  }
  .own {
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0 0 7px 7px;
    font-size: 11px;
    padding: 5px 10px;
    color: var(--muted);
    background: rgb(0 0 0 / 0.15);
  }
  .own.set {
    color: var(--accent);
    font-weight: 600;
  }
  .menu {
    position: fixed;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: 10px;
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
  }
  .menu label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .pins {
    display: flex;
    gap: 8px;
  }
  .pinbtn {
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid transparent;
  }
  .pinbtn.on {
    border-color: #fff;
  }
  .action {
    margin-top: 4px;
    font-size: 12px;
  }
</style>
