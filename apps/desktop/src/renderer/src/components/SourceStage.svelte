<script lang="ts">
  import type { SourceItem } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { pick, picked } from '../lib/sources.svelte.js';
  import {
    CURSORS,
    dragRect,
    HANDLES,
    layerAt,
    roundRect,
    snapToScreen,
    visiblePart,
    type Handle,
    type Rect,
  } from '../lib/stage-geometry.js';
  import { app } from '../lib/state.svelte.js';

  let { scene }: { scene: string | null } = $props();

  const STAGE: Rect = { x: 0, y: 0, w: 1920, h: 1080 };
  const SNAP_PX = 10;
  /** While dragging, OBS is told this often; the box itself follows the pointer with no wait. */
  const SEND_EVERY_MS = 80;

  const sources = $derived(app.sources);
  /** Only draw on the monitor showing the scene the list belongs to. */
  const on = $derived(!!scene && sources.scene === scene);
  let box = $state<HTMLDivElement>()!;

  /** The rect being dragged right now: the picture follows this instead of what OBS last said. */
  let live = $state<{ id: number; rect: Rect } | null>(null);

  const items = $derived(on ? sources.items : []);
  const rectOf = (item: SourceItem): Rect => (live?.id === item.id ? live.rect : item.rect);
  const current = $derived(items.find((i) => i.name === picked.name) ?? null);

  const pc = (v: number, total: number) => `${(v / total) * 100}%`;

  function start(e: PointerEvent, handle: Handle, item: SourceItem) {
    if (item.locked) return;
    e.preventDefault();
    e.stopPropagation();
    pick(item.name);
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);

    const area = box.getBoundingClientRect();
    const scale = area.width / STAGE.w;
    const from = item.rect;
    const startX = e.clientX;
    const startY = e.clientY;
    let last = 0;
    let pending: Rect | null = null;

    const send = (rect: Rect) => {
      pending = null;
      last = performance.now();
      void run('sources.setRect', { id: item.id, rect });
    };

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const corner = handle.length === 2;
      let rect = dragRect(from, handle, (ev.clientX - startX) / scale, (ev.clientY - startY) / scale, {
        keepAspect: corner !== ev.altKey,
        snap: ev.shiftKey ? 0 : 2,
      });
      if (handle === 'move' && !ev.shiftKey) rect = snapToScreen(rect, STAGE, SNAP_PX / scale).rect;
      rect = roundRect(rect);
      live = { id: item.id, rect };
      // Move it in OBS while dragging, but never faster than OBS can follow.
      if (performance.now() - last > SEND_EVERY_MS) send(rect);
      else pending = rect;
    };

    const stop = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
      if (pending) send(pending);
      // Let OBS answer before the box goes back to following the state.
      setTimeout(() => (live = null), 250);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }

  /** Escape lets go of the source, like clicking an empty part of the picture. */
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !picked.name) return;
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    pick(null);
  }

  /** Clicking the picture picks whatever is under the pointer (the one on top wins). */
  function down(e: PointerEvent) {
    const area = box.getBoundingClientRect();
    const scale = area.width / STAGE.w;
    const x = (e.clientX - area.left) / scale;
    const y = (e.clientY - area.top) / scale;
    // The list is top first; hit testing wants bottom first.
    const bottomUp = [...items].reverse();
    const hit = layerAt(
      bottomUp.map((i) => (i.enabled ? rectOf(i) : null)),
      x,
      y,
    );
    if (hit === null) return pick(null);
    const item = bottomUp[hit]!;
    start(e, 'move', item);
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if on && items.length}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" bind:this={box} onpointerdown={down}>
    {#each items as item (item.id)}
      {@const r = rectOf(item)}
      {#if item.enabled}
        <div
          class="hit"
          class:on={item.name === picked.name}
          class:locked={item.locked}
          style:left={pc(r.x, STAGE.w)}
          style:top={pc(r.y, STAGE.h)}
          style:width={pc(r.w, STAGE.w)}
          style:height={pc(r.h, STAGE.h)}
        >
          <span class="tag">{item.name}</span>
        </div>
      {/if}
    {/each}

    {#if current && current.enabled}
      {@const r = rectOf(current)}
      {@const v = visiblePart(r, STAGE)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="sel"
        class:locked={current.locked}
        style:left={pc(r.x, STAGE.w)}
        style:top={pc(r.y, STAGE.h)}
        style:width={pc(r.w, STAGE.w)}
        style:height={pc(r.h, STAGE.h)}
        onpointerdown={(e) => start(e, 'move', current)}
      ></div>
      {#if !current.locked}
        <!-- The handles ride on the part you can see, so a source bigger than the screen still has corners. -->
        <div
          class="grips"
          style:left={pc(v.x, STAGE.w)}
          style:top={pc(v.y, STAGE.h)}
          style:width={pc(v.w, STAGE.w)}
          style:height={pc(v.h, STAGE.h)}
        >
          {#each HANDLES as h (h)}
            <span
              class="h {h}"
              style:cursor={CURSORS[h]}
              role="presentation"
              onpointerdown={(e) => start(e, h, current)}
            ></span>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .stage {
    position: absolute;
    inset: 0;
    touch-action: none;
    cursor: default;
  }
  /* Outlines stay out of the way: they only appear while the pointer is over the picture. */
  .hit {
    position: absolute;
    border: 1px solid transparent;
    pointer-events: none;
    transition: border-color 0.12s;
  }
  .stage:hover .hit {
    border-color: rgb(255 255 255 / 0.22);
  }
  .stage:hover .hit.on {
    border-color: transparent;
  }
  .tag {
    position: absolute;
    left: 0;
    top: -16px;
    padding: 0 5px;
    font-size: 10px;
    border-radius: 4px;
    background: rgb(0 0 0 / 0.6);
    color: #fff;
    white-space: nowrap;
    opacity: 0;
    transition: opacity 0.12s;
  }
  .stage:hover .hit .tag {
    opacity: 0.8;
  }
  .sel {
    position: absolute;
    outline: 2px solid var(--accent);
    outline-offset: -1px;
    cursor: move;
    touch-action: none;
  }
  .sel.locked {
    outline-color: var(--warn);
    cursor: not-allowed;
  }
  .grips {
    position: absolute;
    pointer-events: none;
  }
  .h {
    position: absolute;
    pointer-events: auto;
    width: 10px;
    height: 10px;
    background: #fff;
    border: 1px solid #000;
    border-radius: 2px;
    /* A bigger invisible target, so a small source is still easy to grab. */
    box-shadow: 0 0 0 6px transparent;
    touch-action: none;
  }
  /* Handles sit just inside the box: a source that fills the screen still has grabbable corners. */
  .h.nw {
    left: 0;
    top: 0;
  }
  .h.n {
    left: calc(50% - 5px);
    top: 0;
  }
  .h.ne {
    right: 0;
    top: 0;
  }
  .h.e {
    right: 0;
    top: calc(50% - 5px);
  }
  .h.se {
    right: 0;
    bottom: 0;
  }
  .h.s {
    left: calc(50% - 5px);
    bottom: 0;
  }
  .h.sw {
    left: 0;
    bottom: 0;
  }
  .h.w {
    left: 0;
    top: calc(50% - 5px);
  }
</style>
