<script lang="ts">
  import type { TransitionDef, TransitionFrame, TransitionLayer } from '@project-esports/shared';
  import { sel } from '../lib/editor.svelte.js';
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

  let ruler: HTMLElement;

  const pct = (ms: number) => `${(Math.min(Math.max(ms, 0), draft.durationMs) / draft.durationMs) * 100}%`;
  const order = $derived(draft.layers.map((_, i) => i).reverse()); // top layer first, like layer panels

  function msAt(e: PointerEvent): number {
    const r = ruler.getBoundingClientRect();
    const ms = ((e.clientX - r.left) / r.width) * draft.durationMs;
    return Math.min(draft.durationMs, Math.max(0, Math.round(ms / 10) * 10));
  }

  /** Follow the pointer until it is released (listeners on the window so it works outside the track). */
  function drag(e: PointerEvent, move: (ms: number) => void, done?: () => void) {
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: PointerEvent) => move(msAt(ev));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      done?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function scrub(e: PointerEvent) {
    if (locked) return;
    sel.t = msAt(e);
    drag(e, (ms) => (sel.t = ms));
  }

  function dragFrame(e: PointerEvent, li: number, fi: number) {
    sel.layer = li;
    sel.frame = fi;
    if (locked) return;
    const layer = draft.layers[li]!;
    const frame = layer.frames[fi]!;
    sel.t = frame.at;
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

  /** Double-click on a track: new keyframe there, starting from what the layer looks like at that moment. */
  function addFrame(e: MouseEvent, li: number) {
    if (locked) return;
    const r = ruler.getBoundingClientRect();
    const ms = Math.min(
      draft.durationMs,
      Math.max(0, Math.round((((e.clientX - r.left) / r.width) * draft.durationMs) / 10) * 10),
    );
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
    if (l.type === 'text') return `Text · ${(l.text ?? '').slice(0, 14)}`;
    if (l.type === 'image') return l.src === '$logo' ? 'School logo' : 'Image';
    return 'Box';
  }
  const icon = (l: TransitionLayer) => (l.type === 'text' ? 'T' : l.type === 'image' ? '▣' : '▭');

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

  const ticks = $derived(
    Array.from({ length: Math.floor(draft.durationMs / 100) + 1 }, (_, i) => i * 100).filter(
      (ms) => ms % (draft.durationMs > 2000 ? 500 : 100) === 0,
    ),
  );
</script>

<div class="tl">
  <div class="row">
    <div class="gutter">
      <span class="add">
        <button disabled={locked} onclick={() => onAdd('box')} title="Add a colored box">+ Box</button>
        <button disabled={locked} onclick={() => onAdd('text')} title="Add text">+ Text</button>
        <button disabled={locked} onclick={() => onAdd('image')} title="Add an image or the school logo"
          >+ Image</button
        >
      </span>
    </div>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="track ruler" bind:this={ruler} onpointerdown={scrub}>
      {#each ticks as ms (ms)}
        <span class="tick" style:left={pct(ms)}>{ms % 500 === 0 || draft.durationMs <= 2000 ? ms : ''}</span>
      {/each}
      <div
        class="cover"
        style:left={pct(draft.coverFromMs)}
        style:width="calc({pct(draft.coverToMs)} - {pct(draft.coverFromMs)})"
        title="Screen fully covered between these two points"
      >
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class="grip l"
          onpointerdown={(e) =>
            !locked && drag(e, (ms) => (draft.coverFromMs = Math.min(ms, draft.coverToMs)))}
        ></span>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class="grip r"
          onpointerdown={(e) =>
            !locked && drag(e, (ms) => (draft.coverToMs = Math.max(ms, draft.coverFromMs)))}
        ></span>
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span
        class="cutmark"
        style:left={pct(draft.cutMs)}
        title="OBS switches scene here"
        onpointerdown={(e) => !locked && drag(e, (ms) => (draft.cutMs = ms))}>✂</span
      >
    </div>
  </div>

  {#each order as li (li)}
    {@const layer = draft.layers[li]!}
    <div class="row" class:sel={li === sel.layer}>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="gutter" onclick={() => ((sel.layer = li), (sel.frame = null))}>
        <span class="ico">{icon(layer)}</span>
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
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="track" ondblclick={(e) => addFrame(e, li)} title="Double-click to add a keyframe">
        {#each layer.frames as f, fi (fi)}
          <button
            class="key"
            class:on={li === sel.layer && fi === sel.frame}
            style:left={pct(f.at)}
            title="{f.at} ms"
            aria-label="Keyframe at {f.at} ms"
            onpointerdown={(e) => dragFrame(e, li, fi)}
            ondblclick={(e) => e.stopPropagation()}
          ></button>
        {/each}
      </div>
    </div>
  {/each}

  <div class="lines">
    <span class="playhead" style:left={pct(sel.t)}></span>
  </div>
</div>

<style>
  .tl {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px;
    overflow: auto;
    max-height: 100%;
  }
  .row {
    display: grid;
    grid-template-columns: 190px 1fr;
    align-items: stretch;
    border-radius: 6px;
  }
  .row.sel {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .gutter {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 6px;
    min-width: 0;
  }
  .gutter .ops {
    display: flex;
    gap: 1px;
    margin-left: auto;
    opacity: 0.35;
  }
  .row:hover .ops,
  .row.sel .ops {
    opacity: 1;
  }
  .ops button,
  .add button {
    padding: 0 5px;
    font-size: 11px;
    line-height: 20px;
  }
  .add {
    display: flex;
    gap: 4px;
  }
  .ico {
    width: 14px;
    text-align: center;
    color: var(--muted);
    font-size: 12px;
  }
  .lname {
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .track {
    position: relative;
    height: 26px;
    margin: 0 8px;
    border-radius: 4px;
    background: repeating-linear-gradient(90deg, #1b1e26 0 1px, transparent 1px 10%);
  }
  .ruler {
    height: 30px;
    background: var(--panel-2);
    cursor: col-resize;
  }
  .tick {
    position: absolute;
    top: 14px;
    font-size: 9px;
    color: var(--muted);
    transform: translateX(-50%);
    pointer-events: none;
  }
  .cover {
    position: absolute;
    top: 0;
    height: 9px;
    background: color-mix(in srgb, var(--preview) 55%, transparent);
    border-radius: 3px;
  }
  .grip {
    position: absolute;
    top: -1px;
    width: 7px;
    height: 11px;
    background: var(--preview);
    border-radius: 2px;
    cursor: ew-resize;
  }
  .grip.l {
    left: -3px;
  }
  .grip.r {
    right: -3px;
  }
  .cutmark {
    position: absolute;
    top: 9px;
    transform: translateX(-50%);
    font-size: 12px;
    color: var(--program);
    cursor: ew-resize;
    line-height: 1;
  }
  .key {
    position: absolute;
    top: 50%;
    width: 12px;
    height: 12px;
    padding: 0;
    border-radius: 2px;
    transform: translate(-50%, -50%) rotate(45deg);
    background: var(--muted);
    border: 1px solid #000;
    cursor: ew-resize;
  }
  .key.on {
    background: var(--accent);
    box-shadow: 0 0 0 2px #fff;
  }
  .lines {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: calc(6px + 190px + 8px);
    right: calc(6px + 8px);
    pointer-events: none;
  }
  .playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #fff;
    transform: translateX(-50%);
    box-shadow: 0 0 6px rgb(0 0 0 / 0.6);
  }
</style>
