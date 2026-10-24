<script lang="ts">
  import {
    easingPreset,
    type TransitionDef,
    type TransitionFrame,
    type TransitionLayer,
  } from '@project-esports/shared';
  import { animate, sel } from '../lib/editor.svelte.js';
  import { insertFrame, reorderFrame } from '../lib/frames.js';

  let {
    draft,
    locked,
    onAdd,
  }: {
    draft: TransitionDef;
    locked: boolean;
    onAdd: (type: TransitionLayer['type']) => void;
  } = $props();

  /** The ruler and the lanes share this area, so the playhead can run across both. */
  let area: HTMLElement;

  const clampMs = (ms: number) => Math.min(draft.durationMs, Math.max(0, ms));
  const pct = (ms: number) => `${(clampMs(ms) / draft.durationMs) * 100}%`;
  /** Top layer first, the way layer lists are read. */
  const order = $derived(draft.layers.map((_, i) => i).reverse());

  function msAt(clientX: number, snap = 10): number {
    const r = area.getBoundingClientRect();
    const ms = ((clientX - r.left) / r.width) * draft.durationMs;
    return clampMs(Math.round(ms / snap) * snap);
  }

  /** Follow the pointer until it is released (listeners on the window, so it works anywhere). */
  function drag(e: PointerEvent, move: (ms: number) => void, done?: () => void) {
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: PointerEvent) => move(msAt(ev.clientX, ev.shiftKey ? 1 : 10));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      done?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function scrub(e: PointerEvent) {
    sel.t = msAt(e.clientX);
    drag(e, (ms) => (sel.t = ms));
  }

  function dragFrame(e: PointerEvent, li: number, fi: number) {
    sel.layer = li;
    sel.frame = fi;
    const layer = draft.layers[li]!;
    const frame = layer.frames[fi]!;
    sel.t = frame.at;
    if (locked) return;
    drag(
      e,
      (ms) => {
        frame.at = ms;
        sel.t = ms;
      },
      () => {
        sel.frame = reorderFrame(layer.frames, fi);
      },
    );
  }

  /** Double-click on a lane: a keyframe there, carrying what the layer looks like at that moment. */
  function addFrame(e: MouseEvent, li: number) {
    if (locked) return;
    const ms = msAt(e.clientX);
    const layer = draft.layers[li]!;
    const prev = [...layer.frames].reverse().find((f) => f.at <= ms) ?? layer.frames[0];
    const frame: TransitionFrame = {
      at: ms,
      transform: prev?.transform,
      opacity: prev?.opacity,
      easing: prev?.easing,
    };
    sel.layer = li;
    sel.frame = insertFrame(layer.frames, frame);
    sel.t = ms;
  }

  function layerName(l: TransitionLayer): string {
    if (l.type === 'text') return `Text · ${(l.text ?? '').slice(0, 16)}`;
    if (l.type === 'image') return l.src === '$logo' ? 'School logo' : 'Image';
    return 'Box';
  }
  const icon = (l: TransitionLayer) => (l.type === 'text' ? 'T' : l.type === 'image' ? '▣' : '▭');
  const swatch = (l: TransitionLayer) =>
    l.type === 'box' ? (l.fill ?? '#888') : l.type === 'text' ? (l.color ?? '#fff') : 'transparent';

  function move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= draft.layers.length) return;
    const [l] = draft.layers.splice(i, 1);
    draft.layers.splice(j, 0, l!);
    sel.layer = j;
    sel.frame = null;
  }

  function duplicate(i: number) {
    draft.layers.splice(i + 1, 0, structuredClone($state.snapshot(draft.layers[i]!)));
    sel.layer = i + 1;
    sel.frame = null;
  }

  function remove(i: number) {
    draft.layers.splice(i, 1);
    sel.layer = Math.max(0, Math.min(sel.layer, draft.layers.length - 1));
    sel.frame = null;
  }

  /** A tick roughly every 90 px, on a round number of milliseconds. */
  const ticks = $derived.by(() => {
    const step = [10, 25, 50, 100, 200, 250, 500, 1000].find((s) => draft.durationMs / s <= 14) ?? 1000;
    return Array.from({ length: Math.floor(draft.durationMs / step) + 1 }, (_, i) => i * step);
  });

  /** The piece of lane between two keyframes, drawn with the curve it uses. */
  const segments = (frames: readonly TransitionFrame[]) =>
    frames.slice(0, -1).map((f, i) => ({
      from: f.at,
      to: frames[i + 1]!.at,
      preset: easingPreset(f.easing),
    }));

  /** The speed curve drawn inside the little 24×16 badge in the middle of a segment. */
  const curvePath = (p: readonly [number, number, number, number] | undefined) => {
    const c = p ?? [0, 0, 1, 1];
    return `M2,14 C${2 + c[0] * 20},${14 - c[1] * 12} ${2 + c[2] * 20},${14 - c[3] * 12} 22,2`;
  };
</script>

<div class="tl">
  <div class="cols">
    <div class="left">
      <div class="tools">
        <button disabled={locked} onclick={() => onAdd('box')} title="Add a colored box">+ Box</button>
        <button disabled={locked} onclick={() => onAdd('text')} title="Add text">+ Text</button>
        <button disabled={locked} onclick={() => onAdd('image')} title="Add an image or the school logo"
          >+ Image</button
        >
      </div>
      {#each order as li (li)}
        {@const layer = draft.layers[li]!}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class="gutter"
          class:on={li === sel.layer}
          onclick={() => ((sel.layer = li), (sel.frame = null))}
        >
          <span class="ico" style:color={swatch(layer)}>{icon(layer)}</span>
          <span class="lname" title={layerName(layer)}>{layerName(layer)}</span>
          <span class="ops">
            <button
              title="Bring forward"
              disabled={locked || li === draft.layers.length - 1}
              onclick={() => move(li, 1)}>↑</button
            >
            <button title="Send back" disabled={locked || li === 0} onclick={() => move(li, -1)}>↓</button>
            <button title="Duplicate layer" disabled={locked} onclick={() => duplicate(li)}>⧉</button>
            <button title="Delete layer" disabled={locked} onclick={() => remove(li)}>✕</button>
          </span>
        </div>
      {/each}
      {#if !draft.layers.length}
        <div class="gutter empty">No layers yet · add one above</div>
      {/if}
    </div>

    <div class="right" bind:this={area}>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="ruler" onpointerdown={scrub}>
        {#each ticks as ms (ms)}
          <span class="tick" style:left={pct(ms)}><i></i>{ms}</span>
        {/each}
        <div
          class="cover"
          style:left={pct(draft.coverFromMs)}
          style:width="calc({pct(draft.coverToMs)} - {pct(draft.coverFromMs)})"
          title="The screen is fully covered here — the cut has to happen inside"
        >
          <span class="cover-label">covered</span>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span
            class="grip l"
            title="Start of the covered part"
            onpointerdown={(e) =>
              !locked && drag(e, (ms) => (draft.coverFromMs = Math.min(ms, draft.coverToMs)))}
          ></span>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span
            class="grip r"
            title="End of the covered part"
            onpointerdown={(e) =>
              !locked && drag(e, (ms) => (draft.coverToMs = Math.max(ms, draft.coverFromMs)))}
          ></span>
        </div>
      </div>

      <div class="lanes">
        {#each ticks as ms (ms)}<span class="grid" style:left={pct(ms)}></span>{/each}
        {#each order as li (li)}
          {@const layer = draft.layers[li]!}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="lane"
            class:on={li === sel.layer}
            ondblclick={(e) => addFrame(e, li)}
            onpointerdown={(e) => e.target === e.currentTarget && ((sel.layer = li), scrub(e))}
            title="Double-click to add a keyframe"
          >
            {#each segments(layer.frames) as s, i (i)}
              <span
                class="seg"
                style:left={pct(s.from)}
                style:width="calc({pct(s.to)} - {pct(s.from)})"
                title="{s.preset ? s.preset.name : 'Custom curve'} · {s.to - s.from} ms"
              >
                <span class="segline"></span>
                <svg class="segcurve" viewBox="0 0 24 16" aria-hidden="true">
                  <path d={curvePath(s.preset?.points)} />
                </svg>
              </span>
            {/each}
            {#each layer.frames as f, fi (fi)}
              <button
                class="key"
                class:on={li === sel.layer && fi === sel.frame}
                style:left={pct(f.at)}
                title="{f.at} ms · drag to move"
                aria-label="Keyframe at {f.at} ms"
                onpointerdown={(e) => dragFrame(e, li, fi)}
                ondblclick={(e) => e.stopPropagation()}
              ></button>
            {/each}
          </div>
        {/each}
      </div>

      <!-- Cut marker and playhead run across the ruler and every lane. -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="cut"
        style:left={pct(draft.cutMs)}
        title="OBS switches scene here ({draft.cutMs} ms)"
        onpointerdown={(e) => !locked && drag(e, (ms) => (draft.cutMs = ms))}
      >
        <span class="cut-chip">✂</span>
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="playhead" class:rec={animate.on} style:left={pct(sel.t)} onpointerdown={scrub}>
        <span class="head"></span>
      </div>
    </div>
  </div>
</div>

<style>
  .tl {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 8px 10px 10px;
    overflow: auto;
    min-height: 0;
  }
  .cols {
    display: grid;
    grid-template-columns: 210px minmax(320px, 1fr);
    gap: 10px;
    min-width: 540px;
  }
  .left {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .tools {
    display: flex;
    gap: 5px;
    height: 36px;
    align-items: center;
  }
  .tools button {
    flex: 1;
    padding: 5px 4px;
    font-size: 11px;
    white-space: nowrap;
  }
  .gutter {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 40px;
    padding: 0 8px;
    border-radius: 8px;
    background: var(--panel-2);
    border: 1px solid transparent;
    cursor: pointer;
    min-width: 0;
  }
  .gutter.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--panel-2));
  }
  .gutter.empty {
    color: var(--muted);
    font-size: 12px;
    justify-content: center;
    cursor: default;
  }
  .ico {
    width: 16px;
    text-align: center;
    font-size: 13px;
  }
  .lname {
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ops {
    display: flex;
    gap: 1px;
    margin-left: auto;
    opacity: 0.3;
  }
  .gutter:hover .ops,
  .gutter.on .ops {
    opacity: 1;
  }
  .ops button {
    padding: 0 5px;
    font-size: 11px;
    line-height: 22px;
    border-color: transparent;
    background: none;
  }

  .right {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 5px;
    touch-action: none;
  }
  .ruler {
    position: relative;
    height: 36px;
    border-radius: 8px;
    background: var(--panel-2);
    cursor: col-resize;
  }
  .tick {
    position: absolute;
    top: 4px;
    transform: translateX(-50%);
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .tick i {
    position: absolute;
    left: 50%;
    top: 14px;
    width: 1px;
    height: 7px;
    background: var(--line-2);
  }
  .cover {
    position: absolute;
    bottom: 0;
    height: 13px;
    background: color-mix(in srgb, var(--preview) 55%, transparent);
    border-radius: 0 0 6px 6px;
  }
  .cover-label {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: #06281c;
    pointer-events: none;
  }
  .grip {
    position: absolute;
    top: -3px;
    width: 9px;
    height: 19px;
    border-radius: 3px;
    background: var(--preview);
    cursor: ew-resize;
  }
  .grip.l {
    left: -4px;
  }
  .grip.r {
    right: -4px;
  }

  .lanes {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .grid {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--line);
    pointer-events: none;
  }
  .lane {
    position: relative;
    height: 40px;
    border-radius: 8px;
    background: var(--panel-2);
    border: 1px solid transparent;
  }
  .lane.on {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 9%, var(--panel-2));
  }
  .seg {
    position: absolute;
    top: 0;
    bottom: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .segline {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 3px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--accent) 32%, transparent);
  }
  .segcurve {
    position: relative;
    width: 24px;
    height: 16px;
    background: var(--panel-2);
    border-radius: 3px;
  }
  .segcurve path {
    fill: none;
    stroke: color-mix(in srgb, var(--accent) 90%, #fff);
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .key {
    position: absolute;
    top: 50%;
    width: 15px;
    height: 15px;
    padding: 0;
    border-radius: 3px;
    transform: translate(-50%, -50%) rotate(45deg);
    background: var(--muted);
    border: 1px solid #0b0c10;
    cursor: ew-resize;
  }
  .key:hover {
    background: #fff;
  }
  .key.on {
    background: var(--accent);
    box-shadow: 0 0 0 2px #fff;
  }

  .cut {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--program);
    transform: translateX(-1px);
    cursor: ew-resize;
  }
  .cut-chip {
    position: absolute;
    top: 2px;
    left: 50%;
    transform: translateX(-50%);
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--program);
    color: #fff;
  }
  .playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #fff;
    transform: translateX(-1px);
    cursor: ew-resize;
    box-shadow: 0 0 8px rgb(0 0 0 / 0.75);
  }
  .playhead.rec {
    background: var(--program);
  }
  .playhead .head {
    position: absolute;
    top: 0;
    left: -7px;
    width: 16px;
    height: 12px;
    border-radius: 3px 3px 5px 5px;
    background: inherit;
  }
</style>
