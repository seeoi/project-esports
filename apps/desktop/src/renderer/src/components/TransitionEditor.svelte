<script lang="ts">
  import { preloadImages, STAGE_H, STAGE_W, TransitionPlayer } from '@project-esports/overlays/engine';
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
  import { assetBase } from '../lib/assets.js';
  import { run } from '../lib/commands.js';
  import { closeEditor, editor, sel } from '../lib/editor.svelte.js';
  import { app } from '../lib/state.svelte.js';
  import { toast } from '../lib/toasts.svelte.js';
  import EditorTimeline from './EditorTimeline.svelte';
  import LayerProps from './LayerProps.svelte';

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
  let stage: HTMLDivElement;
  let player: TransitionPlayer | null = null;
  let box: HTMLDivElement;
  let scale = $state(0.3);

  const problem = $derived(transitionProblem({ ...draft, name: draft.name || 'x' }));
  /** What was last sent to the core, so Save goes quiet until something changes again. */
  let savedJson = $state<string | null>(null);
  const dirty = $derived(
    JSON.stringify($state.snapshot(draft)) !== (savedJson ?? (original ? JSON.stringify(original) : '')),
  );

  // The preview follows the playhead while scrubbing, and plays the real thing on ▶.
  $effect(() => {
    player ??= new TransitionPlayer(stage, assetBase());
    if (playing) return;
    const def = $state.snapshot(draft) as TransitionDef;
    if (transitionProblem({ ...def, name: 'x' })) return;
    player.still(def, tr.theme, sel.t);
  });

  $effect(() => {
    preloadImages([$state.snapshot(draft) as TransitionDef], tr.theme, assetBase());
  });

  // Fit the 1920×1080 stage in whatever room the window gives us.
  $effect(() => {
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      scale = Math.min(r.width / STAGE_W, r.height / STAGE_H);
    });
    ro.observe(box);
    return () => ro.disconnect();
  });

  async function play() {
    if (!player || playing) return;
    playing = true;
    const def = $state.snapshot(draft) as TransitionDef;
    const started = performance.now();
    const tick = () => {
      if (!playing) return;
      sel.t = Math.min(def.durationMs, Math.round(performance.now() - started));
      if (sel.t < def.durationMs) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await player.play(def, tr.theme);
    playing = false;
    sel.t = def.cutMs;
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
              src: '$logo',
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
    if (e.key === 'Escape') closeEditor();
    if (e.code === 'Space' && !(e.target as HTMLElement).closest('input, select, textarea')) {
      e.preventDefault();
      void play();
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
      <div class="stageWrap" bind:this={box}>
        <!-- Checkerboard = what the scene below shows through. -->
        <div class="stage" style:transform="scale({scale})" bind:this={stage}></div>
        <div class="overlay" style:width="{STAGE_W * scale}px" style:height="{STAGE_H * scale}px">
          <span class="at mono"
            >{sel.t} ms{sel.t >= draft.coverFromMs && sel.t <= draft.coverToMs ? ' · covered' : ''}</span
          >
          <button class="play" onclick={play} disabled={playing} title="Space">{playing ? '…' : '▶'}</button>
        </div>
      </div>

      <LayerProps {draft} {locked} />
    </div>

    <div class="foot">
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
      <span class="hint">Drag ✂ to move the cut, and the green bar to say when the screen is covered.</span>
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
    width: min(1500px, 100%);
    height: min(940px, 100%);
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
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 12px;
    min-height: 0;
  }
  .stageWrap {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 0;
    border-radius: 10px;
    background:
      linear-gradient(135deg, #22262f 25%, transparent 25%) 0 0 / 22px 22px,
      #171a21;
  }
  .stage {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 1920px;
    height: 1080px;
    margin: -540px 0 0 -960px;
    overflow: hidden;
  }
  .overlay {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 8px;
    pointer-events: none;
    outline: 1px solid var(--line-2);
  }
  .overlay .at,
  .overlay .play {
    pointer-events: auto;
    background: rgb(0 0 0 / 0.55);
    border-radius: 6px;
    padding: 3px 7px;
  }
  .play {
    border: 0;
    font-size: 14px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 14px;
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
