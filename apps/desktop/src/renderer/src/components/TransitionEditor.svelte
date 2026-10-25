<script lang="ts">
  import { STAGE_H, STAGE_W, type TransitionPlayer } from '@project-esports/overlays/engine';
  import {
    BUILT_IN_TRANSITIONS,
    CLIENT_ROLES,
    graphicProblem,
    MAX_DURATION_MS,
    MAX_GRAPHIC_MS,
    MAX_HOLD_MS,
    MIN_DURATION_MS,
    transitionProblem,
    type TransitionDef,
    type TransitionLayer,
  } from '@project-esports/shared';
  import { untrack } from 'svelte';
  import { run } from '../lib/commands.js';
  import {
    animate,
    closeEditor,
    editor,
    fixSelection,
    sel,
    selectGroup,
    selectLayer,
    targetFrames,
  } from '../lib/editor.svelte.js';
  import { draftFromGraphic, graphicFromDraft, type EditorDraft } from '../lib/graphic-draft.js';
  import { History } from '../lib/history.svelte.js';
  import { insertFrame } from '../lib/frames.js';
  import { app } from '../lib/state.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import EditorTimeline from './EditorTimeline.svelte';
  import LayerProps from './LayerProps.svelte';
  import StageEditor from './StageEditor.svelte';

  /** Transitions and graphics are built by the same editor; this says which one is open. */
  const graphic = $derived(editor.kind === 'graphic');
  const tr = $derived(app.transitions);
  const original = $derived.by(() => {
    if (!editor.id) return undefined;
    if (editor.kind === 'graphic') {
      const g = app.graphics.library.find((x) => x.id === editor.id);
      return g ? draftFromGraphic(g) : undefined;
    }
    return tr.library.find((t) => t.id === editor.id);
  });
  const locked = $derived(!!original?.builtIn);
  const role = $derived(
    editor.kind === 'graphic' ? CLIENT_ROLES.graphicsLayer : CLIENT_ROLES.transitionLayer,
  );
  const layerOnline = $derived((app.system.clients[role] ?? 0) > 0);

  /** A brand-new design starts from something that already works, not an empty screen. */
  function blank(): EditorDraft {
    if (editor.kind === 'graphic') {
      const base = app.graphics.library.find((g) => g.id === 'player-lower-third') ?? app.graphics.library[0];
      const def = base
        ? draftFromGraphic(structuredClone($state.snapshot(base)))
        : ({
            id: '',
            name: 'My graphic',
            builtIn: false,
            durationMs: 600,
            layers: [],
            cutMs: 0,
            coverFromMs: 0,
            coverToMs: 0,
          } satisfies EditorDraft);
      return { ...def, id: '', name: 'My graphic', builtIn: false };
    }
    const base = BUILT_IN_TRANSITIONS.find((t) => t.id === 'fade')!;
    return { ...structuredClone(base), id: '', name: 'My transition', builtIn: false };
  }

  // Copy of what is being edited: changes apply when Save is pressed, not while typing.
  let draft = $state<EditorDraft>(
    untrack(() => (original ? (structuredClone($state.snapshot(original)) as EditorDraft) : blank())),
  );
  let playing = $state(false);
  let player: TransitionPlayer | null = null;
  let stageEditor = $state<ReturnType<typeof StageEditor> | null>(null);
  /** How tall the timeline is. Dragged with the bar between the stage and it. */
  let timelineH = $state(260);

  function resizeTimeline(e: PointerEvent) {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = timelineH;
    const onMove = (ev: PointerEvent) =>
      (timelineH = Math.max(120, Math.min(window.innerHeight - 260, startH + startY - ev.clientY)));
    const stop = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', stop);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', stop);
  }

  // Start with the top layer picked, so there is always something to drag.
  untrack(() => selectLayer(draft, draft.layers.length - 1));

  /** Undo and redo. Every settled change is one step. */
  const history = new History<EditorDraft>(untrack(() => $state.snapshot(draft) as EditorDraft));
  let steps = $state(0); // bumped so the buttons know when they can be pressed

  /** Call after a change has settled (a drag that ended, a field that was typed in). */
  function commit() {
    history.push($state.snapshot(draft) as TransitionDef);
    steps++;
  }

  function undo() {
    const prev = history.undo();
    if (!prev) return;
    draft = prev;
    fixSelection(draft);
    steps++;
  }

  function redo() {
    const next = history.redo();
    if (!next) return;
    draft = next;
    fixSelection(draft);
    steps++;
  }
  /** Tells an old play apart from the current one, so pausing and playing again behaves. */
  let playId = 0;

  const problem = $derived(
    graphic
      ? graphicProblem(graphicFromDraft({ ...$state.snapshot(draft), name: draft.name || 'x' }))
      : transitionProblem({ ...draft, name: draft.name || 'x' }),
  );
  /** What was last sent to the core, so Save goes quiet until something changes again. */
  let savedJson = $state<string | null>(null);
  const dirty = $derived(
    JSON.stringify($state.snapshot(draft)) !== (savedJson ?? (original ? JSON.stringify(original) : '')),
  );

  /** Play from the playhead (or from the start when it is already at the end). */
  async function play() {
    if (!player) return;
    if (playing) return pause();
    const def = $state.snapshot(draft) as TransitionDef;
    const from = sel.t >= def.durationMs ? 0 : sel.t;
    const id = ++playId;
    playing = true;
    const started = performance.now() - from;
    const tick = () => {
      if (!playing) return;
      sel.t = Math.min(def.durationMs, Math.round(performance.now() - started));
      if (sel.t < def.durationMs) requestAnimationFrame(tick);
    };
    const done = player.play(def, tr.theme);
    player.seek(from);
    player.resume();
    requestAnimationFrame(tick);
    await done;
    if (id !== playId || !playing) return; // paused, or play was pressed again
    playing = false;
    sel.t = def.durationMs;
  }

  function pause() {
    playId++;
    if (!playing || !player) return;
    sel.t = Math.round(player.currentMs);
    playing = false;
    player.pause();
  }

  const toStart = () => {
    pause();
    sel.t = 0;
  };

  /**
   * Group what is selected. Layers in a group move together, and the group has keyframes of its own,
   * so an animation can be built on top of one that is already there (even for a single layer).
   */
  function groupSelected() {
    const members = sel.layers.filter((i) => draft.layers[i] && !draft.layers[i]!.group);
    if (!members.length) return toast('Pick a layer first.', 'error');
    const id = `g-${Math.random().toString(36).slice(2, 8)}`;
    const n = (draft.groups?.length ?? 0) + 1;
    draft.groups = [...(draft.groups ?? []), { id, name: `Group ${n}`, frames: [{ at: 0 }] }];
    for (const i of members) draft.layers[i]!.group = id;
    selectGroup(draft, id);
    commit();
  }

  function ungroup() {
    if (!sel.group) return;
    const id = sel.group;
    for (const l of draft.layers) if (l.group === id) l.group = undefined;
    draft.groups = (draft.groups ?? []).filter((g) => g.id !== id);
    sel.group = null;
    fixSelection(draft);
    commit();
  }

  /**
   * Delete takes the keyframe when one is picked, and the layers only when none is. Deleting a
   * keyframe never carries on to the layer in the same press: that takes picking the layer first.
   */
  function deleteSelection() {
    if (locked) return;
    const frames = targetFrames(draft);
    if (sel.frame !== null) {
      if (!frames) return;
      if (frames.length <= 1) {
        return toast('That is the only keyframe. Pick the layer itself to delete it.', 'error');
      }
      frames.splice(sel.frame, 1);
      sel.frame = null;
      return commit();
    }
    if (sel.group) return ungroup();
    const gone = sel.layers.slice();
    if (!gone.length) return;
    draft.layers = draft.layers.filter((_, i) => !gone.includes(i));
    fixSelection(draft);
    commit();
  }

  /**
   * Turning Animate on drops the starting keyframe where the playhead is, so the next move already
   * has something to move from.
   */
  function toggleAnimate() {
    if (locked) return;
    animate.on = !animate.on;
    if (!animate.on) return;
    const frames = targetFrames(draft);
    if (!frames) return;
    const at = sel.t;
    const found = frames.findIndex((f) => Math.abs(f.at - at) <= 1);
    if (found >= 0) {
      sel.frame = found;
      return;
    }
    const prev = [...frames].reverse().find((f) => f.at <= at);
    sel.frame = insertFrame(frames, {
      at,
      transform: prev?.transform,
      opacity: prev?.opacity,
      easing: prev?.easing,
    });
    commit();
  }

  function addLayer(type: TransitionLayer['type']) {
    const layer: TransitionLayer =
      type === 'box'
        ? { type, x: 0, y: 0, w: STAGE_W, h: STAGE_H, fill: '$primary', frames: [{ at: 0, opacity: 1 }] }
        : type === 'text'
          ? {
              type,
              x: 0,
              y: STAGE_H / 2 - 110,
              w: STAGE_W,
              h: 220,
              text: '$logoText',
              font: '900 180px/1.2 "Segoe UI", Arial, sans-serif',
              color: '$accent',
              frames: [{ at: 0, opacity: 1 }],
            }
          : {
              type,
              src: tr.theme.logo || (app.assets.items[0]?.file ?? '$logo'),
              fit: 'contain',
              x: STAGE_W / 2 - 300,
              y: STAGE_H / 2 - 200,
              w: 600,
              h: 400,
              frames: [{ at: 0, opacity: 1 }],
            };
    draft.layers.push(layer);
    selectLayer(draft, draft.layers.length - 1);
    commit();
  }

  async function save() {
    if (problem) return toast(problem, 'error');
    const snap = $state.snapshot(draft) as EditorDraft;
    const r = graphic
      ? await run('graphics.save', { def: graphicFromDraft(snap) })
      : await run('transitions.save', { def: snap as TransitionDef });
    if (!r) return;
    editor.id = r.id;
    draft.id = r.id;
    savedJson = JSON.stringify($state.snapshot(draft));
    steps++;
    toast(`"${draft.name}" saved.`);
  }

  async function saveAndClose() {
    if (dirty) await save();
    if (!problem) closeEditor();
  }

  function test() {
    if (problem) return toast(problem, 'error');
    const snap = $state.snapshot(draft) as EditorDraft;
    if (graphic) void run('graphics.test', { def: graphicFromDraft(snap) });
    else void run('transitions.test', { def: snap as TransitionDef });
  }

  async function remove() {
    if (!original || original.builtIn) return;
    await run(graphic ? 'graphics.delete' : 'transitions.delete', { id: original.id });
    closeEditor();
  }

  function editableCopy() {
    draft = {
      ...structuredClone($state.snapshot(draft)),
      id: '',
      name: `${draft.name} copy`.slice(0, 40),
      builtIn: false,
    };
    editor.id = null;
  }

  function onKeydown(e: KeyboardEvent) {
    const typing = !!(e.target as HTMLElement).closest('input, select, textarea');
    if (e.key === 'Escape') return closeEditor();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      return redo();
    }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      return e.shiftKey ? ungroup() : groupSelected();
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      return deleteSelection();
    }
    if (e.code === 'Space') {
      e.preventDefault();
      void play();
    }
    // A = Animate, like most editors.
    if (e.key.toLowerCase() === 'a') toggleAnimate();
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      pause();
      sel.t = e.key === 'Home' ? 0 : draft.durationMs;
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      pause();
      const step = (e.shiftKey ? 100 : 10) * (e.key === 'ArrowLeft' ? -1 : 1);
      sel.t = Math.min(draft.durationMs, Math.max(0, sel.t + step));
    }
  }

  const length = (v: number) => {
    const most = graphic ? MAX_GRAPHIC_MS : MAX_DURATION_MS;
    const ms = Math.min(most, Math.max(MIN_DURATION_MS, Math.round(v / 10) * 10));
    const k = ms / draft.durationMs;
    // Keep the shape: everything moves with the new length.
    draft.layers.forEach((l) => l.frames.forEach((f) => (f.at = Math.round(f.at * k))));
    draft.cutMs = Math.round(draft.cutMs * k);
    draft.coverFromMs = Math.round(draft.coverFromMs * k);
    draft.coverToMs = Math.round(draft.coverToMs * k);
    draft.groups?.forEach((g) => g.frames.forEach((f) => (f.at = Math.round(f.at * k))));
    draft.durationMs = ms;
    sel.t = Math.min(sel.t, ms);
    commit();
  };
</script>

<svelte:window onkeydown={onKeydown} />

<!-- No click-to-close: a drag that ends outside must never throw the work away. -->
<div class="scrim">
  <div
    class="editor"
    role="dialog"
    aria-label={graphic ? 'Graphics editor' : 'Transition editor'}
    style:--tl-h="{timelineH}px"
  >
    <header>
      <input
        class="title"
        bind:value={draft.name}
        maxlength="40"
        disabled={locked}
        aria-label={graphic ? 'Graphic name' : 'Transition name'}
      />
      {#if locked}
        <span class="chip">Built-in · read only</span>
        <button onclick={editableCopy}>Make a copy to edit</button>
      {/if}
      <span class="spacer"></span>
      {#key steps}
        <button class="t" disabled={!history.canUndo} onclick={undo} title="Undo (Ctrl+Z)" aria-label="Undo"
          >↶</button
        >
        <button
          class="t"
          disabled={!history.canRedo}
          onclick={redo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo">↷</button
        >
      {/key}
      {#if problem}<span class="problem">{problem}</span>{/if}
      <button
        onclick={test}
        disabled={!layerOnline}
        title={layerOnline
          ? 'Play it in OBS'
          : graphic
            ? 'Install the graphics layer in OBS first'
            : 'Install the transition layer in OBS first'}
      >
        Test in OBS
      </button>
      {#if original && !original.builtIn}
        <button class="danger" onclick={remove}>Delete</button>
      {/if}
      <button class="primary" onclick={save} disabled={locked || !!problem || !dirty}>Save</button>
      <button onclick={saveAndClose}>{dirty && !locked ? 'Save & close' : 'Close'}</button>
    </header>

    <div class="body">
      <StageEditor
        bind:this={stageEditor}
        {draft}
        {locked}
        {playing}
        {graphic}
        onPlayer={(p) => (player = p)}
        onCommit={commit}
      />
      <LayerProps {draft} {locked} {graphic} onCommit={commit} />
    </div>

    <div class="transport">
      <button class="t" title="Back to the start" aria-label="Back to the start" onclick={toStart}>⏮</button>
      <button class="t play" onclick={play} title="Play / pause (Space)" aria-label="Play or pause"
        >{playing ? '❚❚' : '▶'}</button
      >
      <span class="clock mono">{String(sel.t).padStart(4, ' ')} / {draft.durationMs} ms</span>

      <button
        class="rec"
        class:on={animate.on}
        disabled={locked}
        title="Turn this on to start animating: it drops the first keyframe here, and every move after that records one (A)"
        onclick={toggleAnimate}
      >
        <span class="dot"></span>
        Animate
      </button>

      <span class="sep"></span>
      <button
        disabled={locked || !sel.layers.length || !!sel.group}
        title="Move them together and animate the group on top of what they already do (Ctrl+G)"
        onclick={groupSelected}>Group</button
      >
      {#if sel.group}
        <button disabled={locked} title="Split the group up (Ctrl+Shift+G)" onclick={ungroup}>Ungroup</button>
      {/if}

      <span class="sep"></span>
      <label class="len"
        >Length
        <input
          type="number"
          step="10"
          min={MIN_DURATION_MS}
          max={graphic ? MAX_GRAPHIC_MS : MAX_DURATION_MS}
          value={draft.durationMs}
          disabled={locked}
          onchange={(e) => length(+e.currentTarget.value)}
        />
        ms
      </label>
      {#if graphic}
        <label class="len" title="0 = it stays until you send it away">
          Stays
          <input
            type="number"
            step="100"
            min="0"
            max={MAX_HOLD_MS}
            value={draft.holdMs ?? 0}
            disabled={locked}
            onchange={(e) => {
              draft.holdMs = Math.max(0, Math.min(MAX_HOLD_MS, Math.round(+e.currentTarget.value)));
              commit();
            }}
          />
          ms
        </label>
      {:else}
        <label class="len"
          >Cut at
          <input
            type="number"
            step="10"
            min="0"
            max={draft.durationMs}
            bind:value={draft.cutMs}
            disabled={locked}
          />
          ms
        </label>
      {/if}
      <span class="hint">
        {animate.on
          ? 'Move the playhead, then drag the layer: that movement becomes the animation.'
          : 'Drag to place · Shift+click picks several · Delete removes · Ctrl+Z undoes.'}
      </span>
    </div>

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="grab"
      title="Drag to make the timeline taller or shorter"
      onpointerdown={resizeTimeline}
      ondblclick={() => (timelineH = 260)}
    ></div>
    <div class="tlbox">
      <EditorTimeline {draft} {locked} {graphic} onAdd={addLayer} onCommit={commit} />
    </div>
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgb(0 0 0 / 0.6);
    display: grid;
    place-items: center;
    padding: 24px;
  }
  .editor {
    width: min(1620px, 100%);
    height: min(980px, 100%);
    display: grid;
    /* Fixed rows, so nothing jumps around while you work: stage, transport, grab bar, timeline. */
    grid-template-rows: auto minmax(0, 1fr) auto auto var(--tl-h, 260px);
    overflow: hidden;
    gap: 10px;
    padding: 12px;
    background: var(--bg);
    border: 1px solid var(--line-2);
    border-radius: 14px;
    box-shadow: 0 24px 70px rgb(0 0 0 / 0.6);
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .title {
    font-size: 16px;
    font-weight: 700;
    width: 260px;
  }
  .chip {
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 6px;
    color: var(--warn);
    background: color-mix(in srgb, var(--warn) 12%, transparent);
  }
  .spacer {
    flex: 1;
  }
  .problem {
    font-size: 12px;
    color: var(--warn);
    max-width: 420px;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
    font-weight: 700;
  }
  .danger {
    color: var(--program);
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 310px;
    gap: 12px;
    min-height: 0;
    overflow: hidden;
  }
  .grab {
    height: 10px;
    margin: -4px 0;
    border-radius: 5px;
    cursor: ns-resize;
    background: linear-gradient(var(--line), var(--line)) center / 60px 3px no-repeat;
    touch-action: none;
  }
  .grab:hover {
    background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .tlbox {
    min-height: 0;
    overflow: hidden;
    display: flex;
  }
  .tlbox > :global(*) {
    flex: 1;
    min-height: 0;
  }
  .transport {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .t {
    width: 34px;
    height: 30px;
    padding: 0;
    font-size: 13px;
    display: grid;
    place-items: center;
  }
  .t.play {
    width: 44px;
    background: var(--panel-2);
    border-color: var(--line-2);
    font-size: 14px;
  }
  .t.play:hover {
    border-color: var(--accent);
  }
  .clock {
    font-size: 12px;
    white-space: pre;
    min-width: 108px;
  }
  .rec {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
    font-weight: 600;
    padding: 5px 10px;
  }
  .rec .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--line-2);
  }
  .rec.on {
    background: var(--program);
    border-color: var(--program);
    color: #fff;
  }
  .rec.on .dot {
    background: #fff;
    box-shadow: 0 0 8px #fff;
  }
  .sep {
    width: 1px;
    height: 22px;
    background: var(--line);
  }
  .len {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--muted);
  }
  .len input {
    width: 76px;
    padding: 4px 6px;
  }
  .hint {
    font-size: 11px;
    color: var(--muted);
  }
</style>
