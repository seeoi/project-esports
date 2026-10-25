<script lang="ts">
  import {
    easingPreset,
    type TransitionDef,
    type TransitionFrame,
    type TransitionGroup,
    type TransitionLayer,
  } from '@project-esports/shared';
  import { animate, sel, selectGroup, selectLayer } from '../lib/editor.svelte.js';
  import { insertFrame, reorderFrame } from '../lib/frames.js';

  let {
    draft,
    locked,
    graphic = false,
    onAdd,
    onCommit,
  }: {
    draft: TransitionDef;
    /** A graphic: it has no cut and covers nothing, so those marks are not drawn. */
    graphic?: boolean;
    locked: boolean;
    onAdd: (type: TransitionLayer['type']) => void;
    onCommit: () => void;
  } = $props();

  /** The ruler and the lanes share this area, so the playhead runs across both. */
  let area: HTMLElement;
  let scroller: HTMLElement;
  /** 1 = the whole transition fits; 4 = four screens wide. */
  let zoom = $state(1);
  /** Width of the column with the layer names, so the lanes can be made wider. */
  let names = $state(210);

  function resizeNames(e: PointerEvent) {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = names;
    const onMove = (ev: PointerEvent) => (names = Math.max(90, Math.min(420, startW + ev.clientX - startX)));
    const stop = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', stop);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
  }

  /** Back to showing the whole transition. */
  export function fitTimeline() {
    zoom = 1;
    scroller.scrollLeft = 0;
  }

  const clampMs = (ms: number) => Math.min(draft.durationMs, Math.max(0, ms));
  const pct = (ms: number) => `${(clampMs(ms) / draft.durationMs) * 100}%`;

  /** Rows, top layer first; a group shows its own row with the layers inside it under it. */
  type Row =
    | { kind: 'group'; group: TransitionGroup }
    | { kind: 'layer'; index: number; layer: TransitionLayer; inGroup: boolean };

  const rows = $derived.by((): Row[] => {
    const out: Row[] = [];
    const done: string[] = [];
    for (let i = draft.layers.length - 1; i >= 0; i--) {
      const layer = draft.layers[i]!;
      const g = layer.group ? draft.groups?.find((x) => x.id === layer.group) : undefined;
      if (g && !done.includes(g.id)) {
        done.push(g.id);
        out.push({ kind: 'group', group: g });
        for (let j = draft.layers.length - 1; j >= 0; j--) {
          if (draft.layers[j]!.group === g.id) {
            out.push({ kind: 'layer', index: j, layer: draft.layers[j]!, inGroup: true });
          }
        }
      } else if (!g) {
        out.push({ kind: 'layer', index: i, layer, inGroup: false });
      }
    }
    return out;
  });

  function msAt(clientX: number, snap = 10): number {
    const r = area.getBoundingClientRect();
    const ms = ((clientX - r.left) / r.width) * draft.durationMs;
    return clampMs(Math.round(ms / snap) * snap);
  }

  /**
   * Follow the pointer until it is let go. The element that started the drag captures the pointer,
   * so moving outside it never scrolls the timeline or the panels around it.
   */
  function drag(e: PointerEvent, move: (ms: number) => void, done?: () => void) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* some pointers can't be captured */
    }
    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      move(msAt(ev.clientX, ev.shiftKey ? 1 : 10));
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
      onCommit();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }

  /**
   * Dragging cancels the browser's own double-click, so the second press is spotted by hand: two
   * presses on the same lane within a third of a second add a keyframe.
   */
  let lastPress = { row: -1, at: 0 };
  const pressedTwice = (index: number): boolean => {
    const now = performance.now();
    const twice = lastPress.row === index && now - lastPress.at < 350;
    lastPress = { row: index, at: twice ? 0 : now };
    return twice;
  };

  function scrub(e: PointerEvent) {
    sel.t = msAt(e.clientX);
    drag(e, (ms) => (sel.t = ms));
  }

  const framesOf = (row: Row) => (row.kind === 'group' ? row.group.frames : row.layer.frames);

  function pickRow(row: Row, add = false) {
    if (row.kind === 'group') selectGroup(draft, row.group.id);
    else selectLayer(draft, row.index, { add, inside: row.inGroup });
  }

  const isSelected = (row: Row) =>
    row.kind === 'group' ? sel.group === row.group.id : !sel.group && sel.layers.includes(row.index);

  function dragFrame(e: PointerEvent, row: Row, fi: number) {
    pickRow(row);
    sel.frame = fi;
    const frames = framesOf(row);
    const frame = frames[fi]!;
    sel.t = frame.at;
    if (locked) return;
    drag(
      e,
      (ms) => {
        frame.at = ms;
        sel.t = ms;
      },
      () => {
        sel.frame = reorderFrame(frames, fi);
      },
    );
  }

  /** Double-click on a lane: a keyframe there, carrying what it looks like at that moment. */
  function addFrame(e: MouseEvent, row: Row) {
    if (locked) return;
    const ms = msAt(e.clientX);
    const frames = framesOf(row);
    const prev = [...frames].reverse().find((f) => f.at <= ms) ?? frames[0];
    const frame: TransitionFrame = {
      at: ms,
      transform: prev?.transform,
      opacity: prev?.opacity,
      easing: prev?.easing,
    };
    pickRow(row);
    sel.frame = insertFrame(frames, frame);
    sel.t = ms;
    onCommit();
  }

  function rowName(row: Row): string {
    if (row.kind === 'group') return row.group.name || 'Group';
    const l = row.layer;
    if (l.type === 'text') return `Text · ${(l.text ?? '').slice(0, 16)}`;
    if (l.type === 'image') return l.src === '$logo' ? 'School logo' : 'Image';
    return 'Box';
  }
  const icon = (row: Row) =>
    row.kind === 'group' ? '▦' : row.layer.type === 'text' ? 'T' : row.layer.type === 'image' ? '▣' : '▭';
  const swatch = (row: Row) =>
    row.kind === 'layer' && row.layer.type === 'box'
      ? (row.layer.fill ?? '#888')
      : row.kind === 'layer' && row.layer.type === 'text'
        ? (row.layer.color ?? '#fff')
        : 'var(--accent)';

  function move(index: number, by: number) {
    const j = index + by;
    if (j < 0 || j >= draft.layers.length) return;
    const [l] = draft.layers.splice(index, 1);
    draft.layers.splice(j, 0, l!);
    selectLayer(draft, j, { inside: true });
    onCommit();
  }

  function duplicate(index: number) {
    draft.layers.splice(index + 1, 0, structuredClone($state.snapshot(draft.layers[index]!)));
    selectLayer(draft, index + 1, { inside: true });
    onCommit();
  }

  function removeRow(row: Row) {
    if (row.kind === 'group') {
      draft.groups = (draft.groups ?? []).filter((g) => g.id !== row.group.id);
      draft.layers = draft.layers.filter((l) => l.group !== row.group.id);
    } else {
      draft.layers.splice(row.index, 1);
    }
    selectLayer(draft, Math.min(sel.layer, draft.layers.length - 1));
    onCommit();
  }

  /** A tick roughly every 90 px of the zoomed width, on a round number of milliseconds. */
  const ticks = $derived.by(() => {
    const want = Math.max(3, Math.round(8 * zoom));
    const step = [10, 25, 50, 100, 200, 250, 500, 1000].find((s) => draft.durationMs / s <= want) ?? 1000;
    return Array.from({ length: Math.floor(draft.durationMs / step) + 1 }, (_, i) => i * step);
  });

  /** Ctrl + wheel stretches the timeline around the pointer, like Premiere. */
  function wheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) {
      // A plain wheel slides along the timeline instead of scrolling the page.
      if (scroller.scrollWidth > scroller.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      }
      return;
    }
    e.preventDefault();
    const r = scroller.getBoundingClientRect();
    const at = (scroller.scrollLeft + e.clientX - r.left) / (r.width * zoom);
    const next = Math.min(40, Math.max(0.4, zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
    zoom = next;
    requestAnimationFrame(() => {
      scroller.scrollLeft = at * r.width * next - (e.clientX - r.left);
    });
  }

  /** The piece of lane between two keyframes, drawn with the curve it uses. */
  const segments = (frames: readonly TransitionFrame[]) =>
    frames.slice(0, -1).map((f, i) => ({
      from: f.at,
      to: frames[i + 1]!.at,
      preset: easingPreset(f.easing),
    }));

  /** The speed curve drawn inside the little badge in the middle of a segment. */
  const curvePath = (p: readonly [number, number, number, number] | undefined) => {
    const c = p ?? [0, 0, 1, 1];
    return `M2,14 C${2 + c[0] * 20},${14 - c[1] * 12} ${2 + c[2] * 20},${14 - c[3] * 12} 22,2`;
  };
</script>

<div class="tl" style:--names="{names}px">
  <div class="left">
    <div class="tools">
      <button disabled={locked} onclick={() => onAdd('box')} title="Add a colored box">+ Box</button>
      <button disabled={locked} onclick={() => onAdd('text')} title="Add text">+ Text</button>
      <button disabled={locked} onclick={() => onAdd('image')} title="Add an image or the school logo"
        >+ Image</button
      >
      {#if zoom !== 1}
        <button class="fit" title="Show the whole transition again" onclick={fitTimeline}
          >{Math.round(zoom * 100)}%</button
        >
      {/if}
    </div>
    {#each rows as row, ri (ri)}
      <div
        class="gutter"
        class:on={isSelected(row)}
        class:child={row.kind === 'layer' && row.inGroup}
        class:group={row.kind === 'group'}
      >
        <button
          class="pick"
          title="{rowName(row)} · Shift+click to pick several"
          onclick={(e) => pickRow(row, e.shiftKey)}
        >
          <span class="ico" style:color={swatch(row)}>{icon(row)}</span>
          <span class="lname">{rowName(row)}</span>
        </button>
        <span class="ops">
          {#if row.kind === 'layer'}
            <button
              class:off={row.layer.off}
              title={row.layer.off ? 'Turned off · click to show' : 'Hide this layer'}
              disabled={locked}
              onclick={(e) => {
                e.stopPropagation();
                row.layer.off = !row.layer.off;
                onCommit();
              }}>{row.layer.off ? '◌' : '◉'}</button
            >
            <button
              title="Bring forward"
              disabled={locked || row.index === draft.layers.length - 1}
              onclick={(e) => (e.stopPropagation(), move(row.index, 1))}>↑</button
            >
            <button
              title="Send back"
              disabled={locked || row.index === 0}
              onclick={(e) => (e.stopPropagation(), move(row.index, -1))}>↓</button
            >
            <button
              title="Duplicate layer"
              disabled={locked}
              onclick={(e) => (e.stopPropagation(), duplicate(row.index))}>⧉</button
            >
          {/if}
          <button
            title={row.kind === 'group' ? 'Delete the group and its layers' : 'Delete layer'}
            disabled={locked}
            onclick={(e) => (e.stopPropagation(), removeRow(row))}>✕</button
          >
        </span>
      </div>
    {/each}
    {#if !rows.length}
      <div class="gutter empty">No layers yet · add one above</div>
    {/if}
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="divider"
    title="Drag to make the lanes wider · double-click to reset"
    onpointerdown={resizeNames}
    ondblclick={() => (names = 210)}
  ></div>

  <div class="scroller" bind:this={scroller} onwheel={wheel}>
    <div class="right" bind:this={area} style:width="{zoom * 100}%">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="ruler"
        onpointerdown={scrub}
        title={graphic ? 'Drag here to move through the graphic' : 'Drag here to move through the transition'}
      >
        {#each ticks as ms (ms)}
          <span class="tick" style:left={pct(ms)}><i></i>{ms}</span>
        {/each}
        {#if !graphic}
          <div
            class="cover"
            style:left={pct(draft.coverFromMs)}
            style:width="calc({pct(draft.coverToMs)} - {pct(draft.coverFromMs)})"
            title="The screen is fully covered here — the scene change has to happen inside"
          >
            <span class="cover-label">screen covered</span>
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
        {/if}
      </div>

      <div class="lanes">
        {#each ticks as ms (ms)}<span class="grid" style:left={pct(ms)}></span>{/each}
        {#each rows as row, ri (ri)}
          {@const frames = framesOf(row)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="lane"
            class:on={isSelected(row)}
            class:group={row.kind === 'group'}
            onpointerdown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (pressedTwice(ri)) return addFrame(e, row);
              pickRow(row);
              scrub(e);
            }}
            title="Double-click to add a keyframe"
          >
            {#if frames.length < 2}
              <span class="static">no movement yet{animate.on ? '' : ' · turn on Animate'}</span>
            {/if}
            {#each segments(frames) as s, i (i)}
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
            <!-- A layer that was only placed has no keyframe to show yet. -->
            {#each frames.length > 1 || animate.on ? frames : [] as f, fi (fi)}
              <button
                class="key"
                class:on={isSelected(row) && fi === sel.frame}
                style:left={pct(f.at)}
                title="{f.at} ms · drag to move"
                aria-label="Keyframe at {f.at} ms"
                onpointerdown={(e) => dragFrame(e, row, fi)}
              ></button>
            {/each}
          </div>
        {/each}
      </div>

      <!-- The scene change and the playhead run across the ruler and every lane. -->
      {#if !graphic}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="cut"
          style:left={pct(draft.cutMs)}
          title="OBS changes scene here ({draft.cutMs} ms)"
          onpointerdown={(e) => !locked && drag(e, (ms) => (draft.cutMs = ms))}
        >
          <span class="cut-chip">✂ SCENE CHANGE</span>
        </div>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="playhead" class:rec={animate.on} style:left={pct(sel.t)} onpointerdown={scrub}>
        <span class="head">{sel.t}</span>
      </div>
    </div>
  </div>
</div>

<style>
  .tl {
    min-height: 0;
    display: grid;
    grid-template-columns: var(--names, 210px) 6px minmax(0, 1fr);
    gap: 10px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 8px 10px 10px;
    overflow-y: auto;
    min-height: 0;
  }
  .left {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }
  .divider {
    align-self: stretch;
    border-radius: 3px;
    cursor: ew-resize;
    background: linear-gradient(var(--line), var(--line)) center / 3px 60% no-repeat;
    touch-action: none;
  }
  .divider:hover {
    background-color: color-mix(in srgb, var(--accent) 14%, transparent);
  }
  .tools {
    display: flex;
    gap: 5px;
    height: 40px;
    align-items: center;
  }
  .tools button {
    flex: 1;
    padding: 5px 4px;
    font-size: 11px;
    white-space: nowrap;
  }
  .tools .fit {
    flex: none;
    border-color: var(--accent);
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
  .gutter.child {
    margin-left: 14px;
    background: color-mix(in srgb, var(--panel-2) 75%, #000);
  }
  .gutter.group {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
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
  .pick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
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
    flex: none;
    opacity: 0.35;
  }
  .gutter:hover .ops,
  .gutter.on .ops {
    opacity: 1;
  }
  .ops button {
    padding: 0 4px;
    font-size: 11px;
    line-height: 22px;
    border-color: transparent;
    background: none;
  }
  .ops button.off {
    color: var(--warn);
    opacity: 1;
  }

  .scroller {
    overflow-x: auto;
    overflow-y: hidden;
    min-width: 0;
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
    height: 40px;
    border-radius: 8px;
    background: linear-gradient(180deg, var(--panel-2), color-mix(in srgb, var(--panel-2) 70%, #000));
    cursor: col-resize;
  }
  .tick {
    position: absolute;
    top: 5px;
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
    height: 8px;
    background: var(--line-2);
  }
  .cover {
    position: absolute;
    bottom: 0;
    height: 14px;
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
    letter-spacing: 0.08em;
    color: #06281c;
    white-space: nowrap;
    pointer-events: none;
  }
  .grip {
    position: absolute;
    top: -3px;
    width: 9px;
    height: 20px;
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
  .lane.group {
    background: color-mix(in srgb, var(--accent) 10%, var(--panel-2));
  }
  .lane.on {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 9%, var(--panel-2));
  }
  .static {
    position: absolute;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 10px;
    color: var(--muted);
    pointer-events: none;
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
    /* Only the chip is grabbed, so the line never swallows a click on a lane. */
    pointer-events: none;
  }
  .cut-chip {
    position: absolute;
    pointer-events: auto;
    cursor: ew-resize;
    top: 2px;
    left: 4px;
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 2px 5px;
    border-radius: 4px;
    background: var(--program);
    color: #fff;
    white-space: nowrap;
  }
  .playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #fff;
    transform: translateX(-1px);
    pointer-events: none;
    box-shadow: 0 0 8px rgb(0 0 0 / 0.75);
  }
  .playhead.rec {
    background: var(--program);
  }
  .playhead .head {
    position: absolute;
    pointer-events: auto;
    cursor: ew-resize;
    top: 0;
    left: -18px;
    width: 38px;
    padding: 1px 0 2px;
    text-align: center;
    border-radius: 4px 4px 6px 6px;
    background: inherit;
    color: #10121a;
    font-size: 9px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .playhead.rec .head {
    color: #fff;
  }
</style>
