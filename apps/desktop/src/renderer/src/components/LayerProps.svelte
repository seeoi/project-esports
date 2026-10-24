<script lang="ts">
  import {
    composeTransform,
    FN_LABELS,
    FN_UNITS,
    parseTransform,
    type TransformFn,
    type TransformStep,
  } from '@project-esports/overlays/engine';
  import type { TransitionDef, TransitionFrame } from '@project-esports/shared';
  import { importImage } from '../lib/assets.js';
  import { sel } from '../lib/editor.svelte.js';
  import { reorderFrame } from '../lib/frames.js';
  import { app } from '../lib/state.svelte.js';

  let { draft, locked }: { draft: TransitionDef; locked: boolean } = $props();

  const layer = $derived(draft.layers[sel.layer]);
  const frame = $derived(layer && sel.frame !== null ? layer.frames[sel.frame] : undefined);
  const steps = $derived(frame ? parseTransform(frame.transform) : []);
  const assets = $derived(app.assets.items);

  const EASINGS: Array<[string, string]> = [
    ['linear', 'Linear'],
    ['ease-in', 'Ease in'],
    ['ease-out', 'Ease out'],
    ['ease-in-out', 'Ease in-out'],
    ['cubic-bezier(.2,.8,.2,1)', 'Smooth out'],
    ['cubic-bezier(.7,0,.8,.2)', 'Smooth in'],
    ['cubic-bezier(.65,0,.35,1)', 'Smooth in-out'],
  ];
  const easingKnown = (e: string | undefined) => EASINGS.some(([v]) => v === (e ?? 'linear'));

  /** Quick motions: sets this keyframe's position/size/opacity in one click. */
  const QUICK: Array<[string, Partial<TransitionFrame>]> = [
    ['Hidden', { opacity: 0 }],
    ['Shown', { opacity: 1, transform: 'none' }],
    ['From left', { transform: 'translateX(-101%)' }],
    ['From right', { transform: 'translateX(101%)' }],
    ['From top', { transform: 'translateY(-101%)' }],
    ['From bottom', { transform: 'translateY(101%)' }],
    ['Tiny', { transform: 'scale(0)' }],
    ['Full', { transform: 'scale(1)' }],
  ];

  function setSteps(next: TransformStep[]) {
    if (frame) frame.transform = composeTransform(next);
  }

  function addStep(fn: TransformFn) {
    if (!steps) return;
    const unit = FN_UNITS[fn][0]!;
    setSteps([...steps, { fn, value: fn.startsWith('scale') ? 1 : 0, unit }]);
  }

  function tokenFill(token: string) {
    if (layer) layer.fill = token;
  }

  function size(font: string | undefined): number {
    return Number(/(\d+(?:\.\d+)?)px/.exec(font ?? '')?.[1] ?? 160);
  }

  function setSize(px: number) {
    if (!layer || !(px > 0)) return;
    const f = layer.font ?? '900 160px/1.2 "Segoe UI", Arial, sans-serif';
    layer.font = /\d+(?:\.\d+)?px/.test(f)
      ? f.replace(/\d+(?:\.\d+)?px/, `${px}px`)
      : `900 ${px}px/1.2 sans-serif`;
  }

  async function pickImage(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file || !layer) return;
    const a = await importImage(file);
    if (!a) return;
    layer.src = a.file;
    // Fit the picture into the stage with its own proportions.
    const k = Math.min(1, 900 / (a.width || 900), 600 / (a.height || 600));
    layer.w = Math.round((a.width || 900) * k);
    layer.h = Math.round((a.height || 600) * k);
    layer.x = Math.round((1920 - layer.w) / 2);
    layer.y = Math.round((1080 - layer.h) / 2);
  }

  const hex = (v: string | undefined) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v! : '#ffffff');
</script>

<div class="props">
  {#if !layer}
    <p class="hint">Add a layer with <b>+ Box</b>, <b>+ Text</b> or <b>+ Image</b>.</p>
  {:else}
    <fieldset disabled={locked}>
      <span class="label">LAYER</span>
      <div class="grid4">
        <label>X<input type="number" bind:value={layer.x} /></label>
        <label>Y<input type="number" bind:value={layer.y} /></label>
        <label>W<input type="number" bind:value={layer.w} /></label>
        <label>H<input type="number" bind:value={layer.h} /></label>
      </div>

      {#if layer.type === 'box'}
        <label class="wide"
          >Fill
          <div class="fill">
            <input bind:value={layer.fill} placeholder="#ffffff or $primary" />
            <input
              type="color"
              value={hex(layer.fill)}
              aria-label="Pick a color"
              onchange={(e) => (layer.fill = e.currentTarget.value)}
            />
          </div>
        </label>
        <div class="tokens">
          {#each ['$primary', '$secondary', '$accent'] as tok (tok)}
            <button onclick={() => tokenFill(tok)}>{tok.slice(1)}</button>
          {/each}
        </div>
        <label class="wide">Corner radius<input bind:value={layer.radius} placeholder="0, 24px, 50%" /></label
        >
      {:else if layer.type === 'text'}
        <label class="wide">Text<input bind:value={layer.text} placeholder="$logoText = school name" /></label
        >
        <div class="grid2">
          <label
            >Size (px)<input
              type="number"
              value={size(layer.font)}
              onchange={(e) => setSize(+e.currentTarget.value)}
            /></label
          >
          <label
            >Color
            <div class="fill">
              <input bind:value={layer.color} placeholder="$accent" />
              <input
                type="color"
                value={hex(layer.color)}
                aria-label="Pick a color"
                onchange={(e) => (layer.color = e.currentTarget.value)}
              />
            </div>
          </label>
        </div>
      {:else}
        <label class="wide"
          >Picture
          <select bind:value={layer.src}>
            <option value="$logo">School logo (from ⚙)</option>
            {#each assets as a (a.id)}<option value={a.file}>{a.name}</option>{/each}
          </select>
        </label>
        <label class="file">
          Import an image…
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            onchange={pickImage}
            hidden
          />
        </label>
        <label class="wide"
          >Fit
          <select bind:value={layer.fit}>
            <option value="contain">Whole picture</option>
            <option value="cover">Fill the box</option>
          </select>
        </label>
      {/if}

      <label class="wide"
        >Show
        <select
          value={layer.showIf ?? ''}
          onchange={(e) => (layer.showIf = (e.currentTarget.value || undefined) as typeof layer.showIf)}
        >
          <option value="">Always</option>
          <option value="logo">Only when the school has a logo</option>
          <option value="no-logo">Only when there is no logo</option>
        </select>
      </label>
    </fieldset>

    <fieldset disabled={locked}>
      <span class="label">KEYFRAME</span>
      {#if !frame || !layer}
        <p class="hint">Click a diamond on the timeline. Double-click a row to add one.</p>
      {:else}
        <div class="grid2">
          <label
            >Time (ms)
            <input
              type="number"
              step="10"
              bind:value={frame.at}
              onchange={() => {
                const at = frame.at;
                sel.frame = reorderFrame(layer.frames, sel.frame!);
                sel.t = at;
              }}
            />
          </label>
          <label
            >Opacity {Math.round((frame.opacity ?? 1) * 100)}%
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={frame.opacity ?? 1}
              oninput={(e) => (frame.opacity = +e.currentTarget.value)}
            />
          </label>
        </div>

        <div class="quick">
          {#each QUICK as [name, patch] (name)}
            <button
              onclick={() => {
                Object.assign(frame, patch);
              }}>{name}</button
            >
          {/each}
        </div>

        {#if steps}
          {#each steps as s, i (i)}
            <div class="step">
              <select
                value={s.fn}
                onchange={(e) => {
                  const fn = e.currentTarget.value as TransformFn;
                  setSteps(steps.map((x, j) => (j === i ? { ...x, fn, unit: FN_UNITS[fn][0]! } : x)));
                }}
              >
                {#each Object.entries(FN_LABELS) as [fn, label] (fn)}<option value={fn}>{label}</option
                  >{/each}
              </select>
              <input
                type="number"
                step={s.fn.startsWith('scale') ? 0.05 : 1}
                value={s.value}
                onchange={(e) =>
                  setSteps(steps.map((x, j) => (j === i ? { ...x, value: +e.currentTarget.value } : x)))}
              />
              {#if FN_UNITS[s.fn].length > 1}
                <select
                  value={s.unit}
                  onchange={(e) =>
                    setSteps(
                      steps.map((x, j) =>
                        j === i ? { ...x, unit: e.currentTarget.value as typeof x.unit } : x,
                      ),
                    )}
                >
                  {#each FN_UNITS[s.fn] as u (u)}<option value={u}>{u}</option>{/each}
                </select>
              {:else}
                <span class="unit">{FN_UNITS[s.fn][0]}</span>
              {/if}
              <button title="Remove" onclick={() => setSteps(steps.filter((_, j) => j !== i))}>✕</button>
            </div>
          {/each}
          <select
            class="addstep"
            value=""
            onchange={(e) => {
              if (e.currentTarget.value) addStep(e.currentTarget.value as TransformFn);
              e.currentTarget.value = '';
            }}
          >
            <option value="">+ Move / scale / rotate…</option>
            {#each Object.entries(FN_LABELS) as [fn, label] (fn)}<option value={fn}>{label}</option>{/each}
          </select>
        {:else}
          <label class="wide"
            >Transform (CSS)
            <input bind:value={frame.transform} />
          </label>
        {/if}

        <label class="wide"
          >Movement to the next keyframe
          <select value={frame.easing ?? 'linear'} onchange={(e) => (frame.easing = e.currentTarget.value)}>
            {#each EASINGS as [v, name] (v)}<option value={v}>{name}</option>{/each}
            {#if !easingKnown(frame.easing)}<option value={frame.easing}>Custom</option>{/if}
          </select>
        </label>

        <button
          class="danger"
          disabled={layer.frames.length <= 1}
          onclick={() => {
            layer.frames.splice(sel.frame!, 1);
            sel.frame = null;
          }}>Delete keyframe</button
        >
      {/if}
    </fieldset>
  {/if}
</div>

<style>
  .props {
    display: flex;
    flex-direction: column;
    gap: 14px;
    overflow: auto;
    padding-right: 4px;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11px;
    color: var(--muted);
    min-width: 0;
  }
  input,
  select {
    padding: 4px 6px;
    font-size: 12px;
    min-width: 0;
  }
  input[type='range'] {
    padding: 0;
  }
  input[type='color'] {
    width: 34px;
    flex: none;
    padding: 1px;
    cursor: pointer;
  }
  .grid4 {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .fill {
    display: flex;
    gap: 4px;
  }
  .fill input:first-child {
    flex: 1;
  }
  .tokens,
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .tokens button,
  .quick button,
  .danger,
  .file {
    padding: 3px 8px;
    font-size: 11px;
  }
  .file {
    display: inline-block;
    cursor: pointer;
    border: 1px solid var(--line-2);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
    text-align: center;
  }
  .step {
    display: grid;
    grid-template-columns: 1fr 70px 50px 26px;
    gap: 4px;
    align-items: center;
  }
  .step button {
    padding: 2px 0;
    font-size: 11px;
  }
  .unit {
    font-size: 11px;
    color: var(--muted);
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .danger {
    align-self: flex-start;
  }
</style>
