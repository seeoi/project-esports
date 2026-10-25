<script lang="ts">
  import {
    fromPlacement,
    NO_PLACEMENT,
    placementFromMatrix,
    preloadImages,
    STAGE_H,
    STAGE_W,
    TransitionPlayer,
    type Placement,
  } from '@project-esports/overlays/engine';
  import {
    graphicTokens,
    transitionProblem,
    type TransitionDef,
    type TransitionFrame,
  } from '@project-esports/shared';
  import { untrack } from 'svelte';
  import { assetBase } from '../lib/assets.js';
  import { animate, sel, selectLayer } from '../lib/editor.svelte.js';
  import { insertFrame } from '../lib/frames.js';
  import {
    baseFor,
    CURSORS,
    dragRect,
    HANDLES,
    layerAt,
    mapRect,
    placedRect,
    placementFor,
    roundRect,
    skewFromDrag,
    snapToScreen,
    union,
    type Guide,
    type Handle,
    type Rect,
  } from '../lib/stage-geometry.js';
  import { app } from '../lib/state.svelte.js';

  let {
    draft,
    locked,
    playing,
    graphic = false,
    onPlayer,
    onCommit,
  }: {
    draft: TransitionDef;
    locked: boolean;
    playing: boolean;
    /** A graphic: its `$tokens` are filled in and a missing photo shows a silhouette. */
    graphic?: boolean;
    /** Hands the player to the editor, which runs play/pause. */
    onPlayer: (player: TransitionPlayer) => void;
    /** A drag finished: one step for undo. */
    onCommit: () => void;
  } = $props();

  const theme = $derived(app.transitions.theme);
  /**
   * What the `$tokens` in the design mean right now. The editor shows the real players and logos, so
   * what is dragged here is what goes on air; a photo that is not in yet shows a silhouette instead.
   */
  const tokens = $derived(
    graphic ? graphicTokens(app.people, app.score, app.graphics.context, theme) : undefined,
  );

  /** Room around the 1920×1080 frame, so layers can be parked off screen and still be seen. */
  const MARGIN = 0.3;
  const WORLD_W = STAGE_W * (1 + MARGIN * 2);
  const WORLD_H = STAGE_H * (1 + MARGIN * 2);
  const SCREEN: Rect = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
  const SNAP_PX = 12;

  let wrap: HTMLDivElement;
  let stage: HTMLDivElement;
  let player = $state<TransitionPlayer | null>(null);
  let fit = $state(0.3);
  let zoom = $state(1);
  let pan = $state({ x: 0, y: 0 });
  let panning = $state(false);
  const scale = $derived(fit * zoom);
  let guides = $state<Guide[]>([]);

  /**
   * Where each layer is. `shown` is false for a layer the viewer would not see yet (turned off, or
   * an image with no picture): it still gets an outline here so it can be placed.
   */
  let placed = $state<Array<{ rect: Rect; shown: boolean }>>([]);
  const rects = $derived(placed.map((p) => p.rect));

  // One player for the life of the editor: it is handed to the transport and kept pointed at the
  // local server, where imported images live.
  $effect(() => {
    const p = untrack(
      () =>
        new TransitionPlayer(
          stage,
          assetBase(),
          untrack(() => tokens),
        ),
    );
    p.placeholders = untrack(() => graphic);
    player = p;
    untrack(() => onPlayer(p));
    return () => p.stop();
  });

  $effect(() => {
    if (!player) return;
    player.assetBase = assetBase();
    // Changing who the graphic is about redraws it with the new names and photos.
    player.tokens = tokens;
  });

  $effect(() => {
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      fit = Math.min(r.width / WORLD_W, r.height / WORLD_H);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  });

  $effect(() => {
    preloadImages([$state.snapshot(draft) as TransitionDef], theme, assetBase(), tokens);
  });

  // The stage shows the transition stopped at the playhead, so dragging is always what goes on air.
  $effect(() => {
    const def = $state.snapshot(draft) as TransitionDef;
    const at = sel.t;
    if (playing || !player || transitionProblem({ ...def, name: 'x' })) return;
    player.still(def, theme, at);
    placed = measure();
  });

  // While playing, the selection box follows the animation frame by frame.
  $effect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      placed = measure();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  /** Read each layer off the page, so easings and leans are taken into account. */
  function measure(): Array<{ rect: Rect; shown: boolean }> {
    return draft.layers.map((layer, i) => {
      const base = { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
      const el = player?.elementAt(i);
      if (!el) return { rect: base, shown: false };
      const p = placementFromMatrix(getComputedStyle(el).transform) ?? NO_PLACEMENT;
      return { rect: placedRect(base, p), shown: true };
    });
  }

  /** A group's own box: where its layers sit together, and how the group itself is moved. */
  function groupInfo(id: string): { base: Rect; rect: Rect; placement: Placement } | null {
    const members = draft.layers.map((l, i) => (l.group === id ? i : -1)).filter((i) => i >= 0);
    const base = union(members.map((i) => rects[i]));
    if (!base) return null;
    const el = player?.groupElement(id);
    const placement = (el && placementFromMatrix(getComputedStyle(el).transform)) || NO_PLACEMENT;
    return { base, rect: placedRect(base, placement), placement };
  }

  /** What the selection box is drawn around: a whole group, or the selected layers. */
  const selection = $derived.by((): { rect: Rect; shown: boolean } | null => {
    if (sel.group) {
      const g = groupInfo(sel.group);
      return g ? { rect: g.rect, shown: true } : null;
    }
    if (sel.layers.length > 1) {
      const rect = union(sel.layers.map((i) => rects[i]));
      return rect ? { rect, shown: true } : null;
    }
    return placed[sel.layer] ?? null;
  });

  const toStage = (e: { clientX: number; clientY: number }) => {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };

  /**
   * Follow the pointer until it is let go. The pointer is captured by the element that started the
   * drag, so moving outside never scrolls the panels around it.
   */
  function follow(e: PointerEvent, move: (ev: PointerEvent) => void, done?: () => void) {
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* some pointers can't be captured; the window listeners below still work */
    }
    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      move(ev);
    };
    const stop = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      done?.();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }

  /** How a box is moved and sized right now, read off the page. */
  const own = (el: HTMLElement | null | undefined): Placement =>
    (el && placementFromMatrix(getComputedStyle(el).transform)) || NO_PLACEMENT;

  /** The keyframe at the playhead, adding one that carries what is on screen now if there is none. */
  function keyframeHere(frames: TransitionFrame[], el: HTMLElement | null): TransitionFrame {
    const at = sel.t;
    const found = frames.findIndex((f) => Math.abs(f.at - at) <= 1);
    if (found >= 0) {
      sel.frame = found;
      return frames[found]!;
    }
    const now = el ? placementFromMatrix(getComputedStyle(el).transform) : null;
    const prev = [...frames].reverse().find((f) => f.at <= at);
    const frame: TransitionFrame = {
      at,
      transform: now ? fromPlacement(now) : prev?.transform,
      opacity: el ? Number(getComputedStyle(el).opacity) : prev?.opacity,
      easing: prev?.easing,
    };
    sel.frame = insertFrame(frames, frame);
    return frame;
  }

  function start(e: PointerEvent, handle: Handle) {
    e.preventDefault();
    e.stopPropagation();
    const from = selection?.rect;
    if (locked || !from) return;

    const group = sel.group ? groupInfo(sel.group) : null;
    const single = !group && sel.layers.length === 1 ? draft.layers[sel.layer] : undefined;
    /** Each selected layer with where it is now and how it is moved at this moment. */
    const members = sel.layers.map((i) => ({
      layer: draft.layers[i]!,
      rect: rects[i]!,
      own: own(player?.elementAt(i)),
    }));

    // Leaning a shape (Ctrl + a side handle) only makes sense on one plain layer.
    const leaning = e.ctrlKey && !!single && handle.length === 1;
    const startSkew = { skewX: single?.skewX ?? 0, skewY: single?.skewY ?? 0 };

    // With Animate on the drag is recorded as a keyframe; with it off it moves things themselves.
    const frames = group
      ? (draft.groups?.find((g) => g.id === sel.group)?.frames ?? null)
      : (single?.frames ?? null);
    const el = group ? player?.groupElement(sel.group!) : player?.elementAt(sel.layer);
    const frame = animate.on && frames && !leaning ? keyframeHere(frames, el ?? null) : null;
    /** What the keyframes move: the layer's own box, or the box around the whole group. */
    const base: Rect = group
      ? group.base
      : single
        ? { x: single.x, y: single.y, w: single.w, h: single.h }
        : from;
    const keep: Placement = group ? group.placement : own(el ?? null);
    const startPt = toStage(e);

    const onMove = (ev: PointerEvent) => {
      const p = toStage(ev);
      const dx = p.x - startPt.x;
      const dy = p.y - startPt.y;

      if (leaning && single) {
        const next = skewFromDrag(handle, from, dx, dy, startSkew);
        if (next) Object.assign(single, next);
        return;
      }

      const corner = handle.length === 2;
      let target = dragRect(from, handle, dx, dy, {
        keepAspect: corner !== ev.altKey,
        snap: ev.shiftKey ? 0 : 5,
      });
      if (handle === 'move' && !ev.shiftKey) {
        const snapped = snapToScreen(target, SCREEN, SNAP_PX / scale);
        target = snapped.rect;
        guides = snapped.guides;
      }

      if (frame) {
        // Animate: the movement becomes a keyframe, and nothing else changes.
        frame.transform = fromPlacement(placementFor(base, target, keep));
      } else if (group) {
        // The group is moved by moving its layers, each keeping its place inside it.
        const inside = baseFor(target, group.placement);
        for (const m of members) {
          Object.assign(m.layer, roundRect(baseFor(mapRect(m.rect, group.base, inside), m.own)));
        }
      } else if (members.length > 1) {
        for (const m of members) {
          Object.assign(m.layer, roundRect(baseFor(mapRect(m.rect, from, target), m.own)));
        }
      } else if (single) {
        Object.assign(single, roundRect(baseFor(target, keep)));
      }
    };
    follow(e, onMove, () => {
      guides = [];
      onCommit();
    });
  }

  /**
   * Clicking the stage picks whatever is under the pointer. Ctrl, Alt or the middle button drag the
   * view around instead, from anywhere — handy when the picture is zoomed in.
   */
  function down(e: PointerEvent) {
    if (e.button === 1 || e.altKey || e.ctrlKey || e.metaKey) return startPan(e);
    const p = toStage(e);
    const hit = layerAt(rects, p.x, p.y);
    if (hit === null) return;
    selectLayer(draft, hit, { add: e.shiftKey, inside: e.detail >= 2 });
    start(e, 'move');
  }

  function startPan(e: PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    panning = true;
    const from = { ...pan };
    const sx = e.clientX;
    const sy = e.clientY;
    follow(
      e,
      (ev) => (pan = { x: from.x + ev.clientX - sx, y: from.y + ev.clientY - sy }),
      () => (panning = false),
    );
  }

  /** Ctrl + wheel zooms around the pointer, like every editor. */
  function wheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    const px = e.clientX - (r.left + r.width / 2) - pan.x;
    const py = e.clientY - (r.top + r.height / 2) - pan.y;
    const next = Math.min(6, Math.max(0.25, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const k = next / zoom;
    pan = { x: pan.x - px * (k - 1), y: pan.y - py * (k - 1) };
    zoom = next;
  }

  export function fitView() {
    zoom = 1;
    pan = { x: 0, y: 0 };
  }

  // A graphic never covers the screen: that mark belongs to transitions only.
  const covered = $derived(!graphic && sel.t >= draft.coverFromMs && sel.t <= draft.coverToMs);
  const stageX = (v: number) => (v + STAGE_W * MARGIN) * scale;
  const stageY = (v: number) => (v + STAGE_H * MARGIN) * scale;
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wrap" bind:this={wrap} onwheel={wheel} onpointerdown={down}>
  <div
    class="world"
    class:panning
    style:width="{WORLD_W * scale}px"
    style:height="{WORLD_H * scale}px"
    style:translate="calc(-50% + {pan.x}px) calc(-50% + {pan.y}px)"
    role="presentation"
  >
    <!-- Everything outside this frame is off screen: the viewer never sees it. -->
    <div
      class="frame"
      style:left="{stageX(0)}px"
      style:top="{stageY(0)}px"
      style:width="{STAGE_W * scale}px"
      style:height="{STAGE_H * scale}px"
    >
      <span class="corner tl"></span>
      <span class="corner tr"></span>
      <span class="corner bl"></span>
      <span class="corner br"></span>
      <span class="screen-label">1920 × 1080 · what goes on air</span>
    </div>

    <!-- The layers themselves, drawn by the same engine OBS uses. -->
    <div
      class="stage"
      bind:this={stage}
      style:transform="translate({stageX(0)}px, {stageY(0)}px) scale({scale})"
    ></div>

    <!-- Layers the viewer can't see yet, so they can still be placed. -->
    {#each placed as p, i (i)}
      {#if !p.shown}
        <div
          class="ghost"
          class:on={sel.layers.includes(i)}
          style:left="{stageX(p.rect.x)}px"
          style:top="{stageY(p.rect.y)}px"
          style:width="{p.rect.w * scale}px"
          style:height="{p.rect.h * scale}px"
        >
          <span>{draft.layers[i]?.off ? 'Turned off' : 'Pick a picture'}</span>
        </div>
      {/if}
    {/each}

    {#each guides as g, i (i)}
      {#if g.axis === 'x'}
        <span class="guide v" style:left="{stageX(g.at)}px"></span>
      {:else}
        <span class="guide h" style:top="{stageY(g.at)}px"></span>
      {/if}
    {/each}

    {#if selection && !playing}
      <div
        class="sel"
        class:rec={animate.on}
        style:left="{stageX(selection.rect.x)}px"
        style:top="{stageY(selection.rect.y)}px"
        style:width="{selection.rect.w * scale}px"
        style:height="{selection.rect.h * scale}px"
        role="presentation"
        onpointerdown={(e) => start(e, 'move')}
      >
        {#each HANDLES as h (h)}
          <span class="h {h}" style:cursor={CURSORS[h]} role="presentation" onpointerdown={(e) => start(e, h)}
          ></span>
        {/each}
        {#if sel.group}<span class="tagline">group</span>{/if}
      </div>
    {/if}

    <div class="hud">
      <span class="chip mono" class:covered>{sel.t} ms{covered ? ' · covered' : ''}</span>
      {#if animate.on}
        <span class="chip rec">● Animate: dragging writes a keyframe</span>
      {:else if !locked}
        <span class="chip">Drag to place · Ctrl+drag a side to lean it · Ctrl+wheel to zoom</span>
      {/if}
      {#if zoom !== 1}
        <button class="chip zoom" onclick={fitView}>{Math.round(zoom * 100)}% · fit</button>
      {/if}
    </div>
  </div>
</div>

<style>
  .wrap {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 0;
    min-width: 0;
    border-radius: 10px;
    background: #0a0b0e;
    overflow: hidden;
  }
  .world.panning {
    cursor: grabbing;
  }
  .world {
    position: absolute;
    left: 50%;
    top: 50%;
    /* Off-screen area: visibly not part of the picture. */
    background: repeating-linear-gradient(45deg, #15171d 0 8px, #101218 8px 16px), #101218;
    border-radius: 8px;
    touch-action: none;
  }
  .frame {
    position: absolute;
    background:
      linear-gradient(135deg, #272c36 25%, transparent 25%) 0 0 / 24px 24px,
      #1a1d24;
    box-shadow:
      0 0 0 1px rgb(255 255 255 / 0.35),
      0 0 40px rgb(0 0 0 / 0.6);
    pointer-events: none;
  }
  .corner {
    position: absolute;
    width: 18px;
    height: 18px;
    border: 2px solid #fff;
    opacity: 0.85;
  }
  .corner.tl {
    left: -1px;
    top: -1px;
    border-right: 0;
    border-bottom: 0;
  }
  .corner.tr {
    right: -1px;
    top: -1px;
    border-left: 0;
    border-bottom: 0;
  }
  .corner.bl {
    left: -1px;
    bottom: -1px;
    border-right: 0;
    border-top: 0;
  }
  .corner.br {
    right: -1px;
    bottom: -1px;
    border-left: 0;
    border-top: 0;
  }
  .screen-label {
    position: absolute;
    left: 0;
    top: -18px;
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--muted);
    white-space: nowrap;
  }
  .stage {
    position: absolute;
    left: 0;
    top: 0;
    width: 1920px;
    height: 1080px;
    transform-origin: 0 0;
    pointer-events: none;
  }
  .ghost {
    position: absolute;
    display: grid;
    place-items: center;
    border: 2px dashed var(--line-2);
    border-radius: 4px;
    color: var(--muted);
    font-size: 11px;
    pointer-events: none;
  }
  .ghost.on {
    border-color: color-mix(in srgb, var(--accent) 70%, transparent);
  }
  .guide {
    position: absolute;
    background: #ff5bd0;
    pointer-events: none;
  }
  .guide.v {
    top: 0;
    bottom: 0;
    width: 1px;
  }
  .guide.h {
    left: 0;
    right: 0;
    height: 1px;
  }
  .sel {
    position: absolute;
    outline: 2px solid var(--accent);
    outline-offset: -1px;
    cursor: move;
    touch-action: none;
  }
  .sel.rec {
    outline-color: var(--program);
  }
  .tagline {
    position: absolute;
    left: 0;
    top: -17px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: var(--accent);
  }
  .h {
    position: absolute;
    width: 11px;
    height: 11px;
    background: #fff;
    border: 1px solid #000;
    border-radius: 2px;
    /* A bigger invisible target, so the corners are easy to grab even on a tiny selection. */
    box-shadow: 0 0 0 7px transparent;
    touch-action: none;
  }
  .h.nw {
    left: -6px;
    top: -6px;
  }
  .h.n {
    left: calc(50% - 5px);
    top: -6px;
  }
  .h.ne {
    right: -6px;
    top: -6px;
  }
  .h.e {
    right: -6px;
    top: calc(50% - 5px);
  }
  .h.se {
    right: -6px;
    bottom: -6px;
  }
  .h.s {
    left: calc(50% - 5px);
    bottom: -6px;
  }
  .h.sw {
    left: -6px;
    bottom: -6px;
  }
  .h.w {
    left: -6px;
    top: calc(50% - 5px);
  }
  .hud {
    position: absolute;
    left: 8px;
    bottom: 8px;
    display: flex;
    gap: 6px;
    pointer-events: none;
  }
  .chip {
    font-size: 11px;
    padding: 3px 8px;
    border-radius: 6px;
    background: rgb(0 0 0 / 0.6);
    color: var(--muted);
  }
  .chip.covered {
    color: var(--preview);
  }
  .chip.rec {
    color: #fff;
    background: var(--program);
    font-weight: 600;
  }
  .chip.zoom {
    pointer-events: auto;
    border: 0;
  }
</style>
