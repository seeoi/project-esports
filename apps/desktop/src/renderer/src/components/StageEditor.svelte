<script lang="ts">
  import {
    fromPlacement,
    NO_PLACEMENT,
    placementFromMatrix,
    preloadImages,
    STAGE_H,
    STAGE_W,
    toPlacement,
    TransitionPlayer,
    type Placement,
  } from '@project-esports/overlays/engine';
  import { transitionProblem, type TransitionDef, type TransitionFrame } from '@project-esports/shared';
  import { untrack } from 'svelte';
  import { assetBase } from '../lib/assets.js';
  import { animate, sel } from '../lib/editor.svelte.js';
  import { insertFrame } from '../lib/frames.js';
  import {
    baseFor,
    CURSORS,
    dragRect,
    HANDLES,
    layerAt,
    placedRect,
    placementFor,
    roundRect,
    type Handle,
    type Rect,
  } from '../lib/stage-geometry.js';
  import { app } from '../lib/state.svelte.js';

  let {
    draft,
    locked,
    playing,
    onPlayer,
  }: {
    draft: TransitionDef;
    locked: boolean;
    playing: boolean;
    /** Hands the player to the editor, which runs play/pause. */
    onPlayer: (player: TransitionPlayer) => void;
  } = $props();

  const theme = $derived(app.transitions.theme);

  /** Room around the 1920×1080 frame, so layers can be parked off screen and still be seen. */
  const MARGIN = 0.26;
  const WORLD_W = STAGE_W * (1 + MARGIN * 2);
  const WORLD_H = STAGE_H * (1 + MARGIN * 2);

  let wrap: HTMLDivElement;
  let stage: HTMLDivElement;
  let player = $state<TransitionPlayer | null>(null);
  let scale = $state(0.3);
  /**
   * Where each layer is right now. `shown` is false for a layer the viewer would not see yet (an
   * image with no picture, or one hidden by "show only with/without logo"): it is still shown here
   * as an outline so it can be placed.
   */
  let placed = $state<Array<{ rect: Rect; shown: boolean }>>([]);
  const rects = $derived(placed.map((p) => p.rect));

  // One player for the life of the editor: it is handed to the transport and kept pointed at the
  // local server, where imported images live.
  $effect(() => {
    const p = untrack(() => new TransitionPlayer(stage, assetBase()));
    player = p;
    untrack(() => onPlayer(p));
    return () => p.stop();
  });

  $effect(() => {
    if (player) player.assetBase = assetBase();
  });

  $effect(() => {
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      scale = Math.min(r.width / WORLD_W, r.height / WORLD_H);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  });

  $effect(() => {
    preloadImages([$state.snapshot(draft) as TransitionDef], theme, assetBase());
  });

  // The stage shows the transition stopped at the playhead, so dragging a layer is always what you
  // get on air. Rebuilt on every change, then the selection box is measured again.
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

  /** Read each layer off the page, so easings and rotations are taken into account. */
  function measure(): Array<{ rect: Rect; shown: boolean }> {
    return draft.layers.map((layer, i) => {
      const base = { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
      const el = player?.elementAt(i);
      if (!el) return { rect: base, shown: false };
      const p = placementFromMatrix(getComputedStyle(el).transform) ?? NO_PLACEMENT;
      return { rect: placedRect(base, p), shown: true };
    });
  }

  const selected = $derived(placed[sel.layer] ?? null);

  const toStage = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / scale - STAGE_W * MARGIN,
      y: (e.clientY - r.top) / scale - STAGE_H * MARGIN,
    };
  };

  /** The keyframe at the playhead, adding one that carries what is on screen now if there is none. */
  function keyframeHere(li: number): TransitionFrame | null {
    const layer = draft.layers[li];
    if (!layer) return null;
    const at = sel.t;
    const found = layer.frames.findIndex((f) => Math.abs(f.at - at) <= 1);
    if (found >= 0) {
      sel.frame = found;
      return layer.frames[found]!;
    }
    const el = player?.elementAt(li);
    const now = el ? placementFromMatrix(getComputedStyle(el).transform) : null;
    const prev = [...layer.frames].reverse().find((f) => f.at <= at);
    const frame: TransitionFrame = {
      at,
      transform: now ? fromPlacement(now) : prev?.transform,
      opacity: el ? Number(getComputedStyle(el).opacity) : prev?.opacity,
      easing: prev?.easing,
    };
    sel.frame = insertFrame(layer.frames, frame);
    return frame;
  }

  function start(e: PointerEvent, handle: Handle, li: number) {
    e.preventDefault();
    e.stopPropagation();
    sel.layer = li;
    const layer = draft.layers[li];
    const from = rects[li];
    if (locked || !layer || !from) return;

    // With Animate on, the drag is recorded as a keyframe; with it off, it moves the layer itself.
    const frame = animate.on ? keyframeHere(li) : null;
    if (animate.on && !frame) return;
    const base: Rect = { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
    const keep: Placement =
      (animate.on ? toPlacement(frame!.transform, { w: layer.w, h: layer.h }) : null) ?? NO_PLACEMENT;
    const startPt = toStage(e);

    const onMove = (ev: PointerEvent) => {
      const p = toStage(ev);
      const corner = handle.length === 2;
      const target = dragRect(from, handle, p.x - startPt.x, p.y - startPt.y, {
        keepAspect: corner !== ev.altKey,
        snap: ev.shiftKey ? 0 : 10,
      });
      if (animate.on && frame) {
        frame.transform = fromPlacement(placementFor(base, target, keep));
      } else {
        Object.assign(layer, roundRect(baseFor(target, keep)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  /** Clicking empty space picks whatever layer is under the pointer. */
  function pick(e: PointerEvent) {
    const p = toStage(e);
    const hit = layerAt(rects, p.x, p.y);
    if (hit !== null) {
      sel.layer = hit;
      start(e, 'move', hit);
    }
  }

  const covered = $derived(sel.t >= draft.coverFromMs && sel.t <= draft.coverToMs);
</script>

<div class="wrap" bind:this={wrap}>
  <div
    class="world"
    style:width="{WORLD_W * scale}px"
    style:height="{WORLD_H * scale}px"
    role="presentation"
    onpointerdown={pick}
  >
    <!-- Everything outside this frame is off screen: the viewer never sees it. -->
    <div
      class="frame"
      style:left="{STAGE_W * MARGIN * scale}px"
      style:top="{STAGE_H * MARGIN * scale}px"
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
      style:transform="translate({STAGE_W * MARGIN * scale}px, {STAGE_H * MARGIN * scale}px) scale({scale})"
    ></div>

    <!-- Layers the viewer can't see yet, so they can still be placed. -->
    {#each placed as p, i (i)}
      {#if !p.shown}
        <div
          class="ghost"
          class:on={i === sel.layer}
          style:left="{(p.rect.x + STAGE_W * MARGIN) * scale}px"
          style:top="{(p.rect.y + STAGE_H * MARGIN) * scale}px"
          style:width="{p.rect.w * scale}px"
          style:height="{p.rect.h * scale}px"
        >
          <span>{draft.layers[i]?.type === 'image' ? 'Pick a picture' : 'Hidden here'}</span>
        </div>
      {/if}
    {/each}

    {#if selected && !playing}
      {@const r = {
        x: (selected.rect.x + STAGE_W * MARGIN) * scale,
        y: (selected.rect.y + STAGE_H * MARGIN) * scale,
        w: selected.rect.w * scale,
        h: selected.rect.h * scale,
      }}
      <div
        class="sel"
        class:rec={animate.on}
        style:left="{r.x}px"
        style:top="{r.y}px"
        style:width="{r.w}px"
        style:height="{r.h}px"
        role="presentation"
        onpointerdown={(e) => start(e, 'move', sel.layer)}
      >
        {#each HANDLES as h (h)}
          <span
            class="h {h}"
            style:cursor={CURSORS[h]}
            role="presentation"
            onpointerdown={(e) => start(e, h, sel.layer)}
          ></span>
        {/each}
      </div>
    {/if}

    <div class="hud">
      <span class="chip mono" class:covered>{sel.t} ms{covered ? ' · covered' : ''}</span>
      {#if animate.on}
        <span class="chip rec">● Animate: dragging writes a keyframe</span>
      {:else if !locked}
        <span class="chip">Drag to place the layer · Animate to record movement</span>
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
  .world {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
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
  .h {
    position: absolute;
    width: 11px;
    height: 11px;
    background: #fff;
    border: 1px solid #000;
    border-radius: 2px;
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
</style>
