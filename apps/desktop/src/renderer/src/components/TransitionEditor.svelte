<script lang="ts">
  import { STAGE_H, STAGE_W, type TransitionPlayer } from '@project-esports/overlays/engine';
  import {
    BUILT_IN_TRANSITIONS,
    CLIENT_ROLES,
    MAX_DURATION_MS,
    MIN_DURATION_MS,
    transitionProblem,
    type TransitionDef,
    type TransitionLayer,
  } from '@project-esports/shared';
  import { untrack } from 'svelte';
  import { run } from '../lib/commands.js';
  import { animate, closeEditor, editor, sel } from '../lib/editor.svelte.js';
  import { app } from '../lib/state.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import EditorTimeline from './EditorTimeline.svelte';
  import LayerProps from './LayerProps.svelte';
  import StageEditor from './StageEditor.svelte';

  const tr = $derived(app.transitions);
  const original = $derived(editor.id ? tr.library.find((t) => t.id === editor.id) : undefined);
  const locked = $derived(!!original?.builtIn);
  const layerOnline = $derived((app.system.clients[CLIENT_ROLES.transitionLayer] ?? 0) > 0);

  /** A brand-new transition starts from something that already works, not an empty screen. */
  function blank(): TransitionDef {
    const base = BUILT_IN_TRANSITIONS.find((t) => t.id === 'fade')!;
    return { ...structuredClone(base), id: '', name: 'My transition', builtIn: false };
  }

  // Copy of what is being edited: changes apply when Save is pressed, not while typing.
  let draft = $state<TransitionDef>(
    untrack(() => (original ? (structuredClone($state.snapshot(original)) as TransitionDef) : blank())),
  );
  let playing = $state(false);
  let player: TransitionPlayer | null = null;
  /** Tells an old play apart from the current one, so pausing and playing again behaves. */
  let playId = 0;

  const problem = $derived(transitionProblem({ ...draft, name: draft.name || 'x' }));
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
    sel.layer = draft.layers.length - 1;
    sel.frame = 0;
  }

  async function save() {
    if (problem) return toast(problem, 'error');
    const r = await run('transitions.save', { def: $state.snapshot(draft) as TransitionDef });
    if (!r) return;
    editor.id = r.id;
    draft.id = r.id;
    savedJson = JSON.stringify($state.snapshot(draft));
    toast(`"${draft.name}" saved.`);
  }

  async function saveAndClose() {
    if (dirty) await save();
    if (!problem) closeEditor();
  }

  function test() {
    if (problem) return toast(problem, 'error');
    void run('transitions.test', { def: $state.snapshot(draft) as TransitionDef });
  }

  async function remove() {
    if (!original || original.builtIn) return;
    await run('transitions.delete', { id: original.id });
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
    if (typing) return;
    if (e.code === 'Space') {
      e.preventDefault();
      void play();
    }
    // A = Animate, like most editors.
    if (e.key.toLowerCase() === 'a' && !locked) animate.on = !animate.on;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      pause();
      const step = (e.shiftKey ? 100 : 10) * (e.key === 'ArrowLeft' ? -1 : 1);
      sel.t = Math.min(draft.durationMs, Math.max(0, sel.t + step));
    }
  }

  const length = (v: number) => {
    const ms = Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(v / 10) * 10));
    const k = ms / draft.durationMs;
    // Keep the shape: everything moves with the new length.
    draft.layers.forEach((l) => l.frames.forEach((f) => (f.at = Math.round(f.at * k))));
    draft.cutMs = Math.round(draft.cutMs * k);
    draft.coverFromMs = Math.round(draft.coverFromMs * k);
    draft.coverToMs = Math.round(draft.coverToMs * k);
    draft.durationMs = ms;
    sel.t = Math.min(sel.t, ms);
  };
</script>

<svelte:window onkeydown={onKeydown} />

<div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && closeEditor()}>
  <div class="editor" role="dialog" aria-label="Transition editor">
    <header>
      <input
        class="title"
        bind:value={draft.name}
        maxlength="40"
        disabled={locked}
        aria-label="Transition name"
      />
      {#if locked}
        <span class="chip">Built-in · read only</span>
        <button onclick={editableCopy}>Make a copy to edit</button>
      {/if}
      <span class="spacer"></span>
      {#if problem}<span class="problem">{problem}</span>{/if}
      <button
        onclick={test}
        disabled={!layerOnline}
        title={layerOnline ? 'Play it in OBS' : 'Install the transition layer in OBS first'}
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
      <StageEditor {draft} {locked} {playing} onPlayer={(p) => (player = p)} />
      <LayerProps {draft} {locked} />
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
        title="While this is on, moving or resizing a layer on the stage records a keyframe (A)"
        onclick={() => (animate.on = !animate.on)}
      >
        <span class="dot"></span>
        Animate
      </button>

      <span class="sep"></span>
      <label class="len"
        >Length
        <input
          type="number"
          step="10"
          min={MIN_DURATION_MS}
          max={MAX_DURATION_MS}
          value={draft.durationMs}
          disabled={locked}
          onchange={(e) => length(+e.currentTarget.value)}
        />
        ms
      </label>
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
      <span class="hint">
        {animate.on
          ? 'Move the playhead, then drag the layer: that movement becomes the animation.'
          : 'Drag the layer to place it · ✂ is the cut · the green bar is when the screen is covered.'}
      </span>
    </div>

    <EditorTimeline {draft} {locked} onAdd={addLayer} />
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
    grid-template-rows: auto minmax(0, 1fr) auto auto;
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
