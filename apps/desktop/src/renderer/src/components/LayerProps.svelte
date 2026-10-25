<script lang="ts">
  import {
    composeTransform,
    FN_LABELS,
    FN_UNITS,
    parseTransform,
    STAGE_H,
    STAGE_W,
    type TransformFn,
    type TransformStep,
  } from '@project-esports/overlays/engine';
  import {
    EASING_PRESETS,
    easingPreset,
    PICTURE_TOKENS,
    TOKEN_GROUPS,
    type TransitionDef,
    type TransitionFrame,
  } from '@project-esports/shared';
  import { importImage } from '../lib/assets.js';
  import { animate, sel, targetFrames } from '../lib/editor.svelte.js';
  import { insertFrame, reorderFrame } from '../lib/frames.js';
  import { alignRect, type Align, type Rect } from '../lib/stage-geometry.js';
  import { app } from '../lib/state.svelte.js';

  let {
    draft,
    locked,
    graphic = false,
    onCommit,
  }: {
    draft: TransitionDef;
    locked: boolean;
    /** A graphic: words and pictures can come from the schools and players. */
    graphic?: boolean;
    onCommit: () => void;
  } = $props();

  /**
   * Put a piece of data into a text line. The design keeps the token, so the same graphic works for
   * every player: it is filled in when it plays.
   */
  function addToken(which: 'text' | 'text2', token: string) {
    if (!layer || !token) return;
    const was = layer[which] ?? '';
    layer[which] = was ? `${was} ${token}` : token;
    onCommit();
  }

  const group = $derived(sel.group ? draft.groups?.find((g) => g.id === sel.group) : undefined);
  const layer = $derived(group ? undefined : draft.layers[sel.layer]);
  const frames = $derived(targetFrames(draft));
  const frame = $derived(frames && sel.frame !== null ? frames[sel.frame] : undefined);
  const steps = $derived(frame ? parseTransform(frame.transform) : []);
  const assets = $derived(app.assets.items);
  const SCREEN: Rect = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };

  /** Quick poses: set this keyframe's place or fade in one click. */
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

  const ALIGN: Array<[Align, string, string]> = [
    ['left', '⇤', 'Against the left edge'],
    ['center', '⇔', 'Centred left to right'],
    ['right', '⇥', 'Against the right edge'],
    ['top', '⇡', 'Against the top'],
    ['middle', '⇕', 'Centred top to bottom'],
    ['bottom', '⇣', 'Against the bottom'],
    ['fill', '⤢', 'Fill the whole screen'],
  ];

  /** Little preview of a speed curve: flat means steady, steep means fast. */
  const curve = (p: readonly [number, number, number, number]) =>
    `M2,22 C${2 + p[0] * 32},${22 - p[1] * 20} ${2 + p[2] * 32},${22 - p[3] * 20} 34,2`;

  function setSteps(next: TransformStep[]) {
    if (frame) frame.transform = composeTransform(next);
    onCommit();
  }

  function addStep(fn: TransformFn) {
    if (!steps) return;
    setSteps([...steps, { fn, value: fn.startsWith('scale') ? 1 : 0, unit: FN_UNITS[fn][0]! }]);
  }

  function align(where: Align) {
    if (!layer) return;
    Object.assign(layer, alignRect({ x: layer.x, y: layer.y, w: layer.w, h: layer.h }, where, SCREEN));
    onCommit();
  }

  const size = (font: string | undefined, fallback: number): number =>
    Number(/(\d+(?:\.\d+)?)px/.exec(font ?? '')?.[1] ?? fallback);

  function setSize(which: 'font' | 'font2', px: number) {
    if (!layer || !(px > 0)) return;
    const base =
      which === 'font' ? '900 160px "Segoe UI", Arial, sans-serif' : '600 60px "Segoe UI", Arial, sans-serif';
    const f = layer[which] ?? base;
    layer[which] = /\d+(?:\.\d+)?px/.test(f) ? f.replace(/\d+(?:\.\d+)?px/, `${px}px`) : base;
    onCommit();
  }

  async function pickImage(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file || !layer) return;
    const a = await importImage(file);
    if (!a) return;
    layer.src = a.file;
    // Fit the picture on the stage with its own proportions.
    const k = Math.min(1, 900 / (a.width || 900), 600 / (a.height || 600));
    layer.w = Math.round((a.width || 900) * k);
    layer.h = Math.round((a.height || 600) * k);
    layer.x = Math.round((STAGE_W - layer.w) / 2);
    layer.y = Math.round((STAGE_H - layer.h) / 2);
    onCommit();
  }

  /** Put a keyframe at the playhead for whatever is selected (the confirm button). */
  function addKeyframe() {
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
    onCommit();
  }

  const hex = (v: string | undefined) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v! : '#ffffff');
</script>

<div class="props">
  {#if group}
    <fieldset disabled={locked}>
      <span class="label">GROUP</span>
      <input bind:value={group.name} maxlength="30" onchange={onCommit} aria-label="Group name" />
      <p class="hint">
        Its layers move together. Keyframes here move the whole group on top of whatever each layer is already
        doing.
      </p>
    </fieldset>
  {:else if !layer}
    <p class="hint">Add a layer with <b>+ Box</b>, <b>+ Text</b> or <b>+ Image</b>.</p>
  {:else}
    <fieldset disabled={locked}>
      <span class="label">LAYER</span>
      <div class="grid4">
        <label>X<input type="number" bind:value={layer.x} onchange={onCommit} /></label>
        <label>Y<input type="number" bind:value={layer.y} onchange={onCommit} /></label>
        <label>W<input type="number" bind:value={layer.w} onchange={onCommit} /></label>
        <label>H<input type="number" bind:value={layer.h} onchange={onCommit} /></label>
      </div>
      <div class="align">
        {#each ALIGN as [where, glyph, title] (where)}
          <button {title} aria-label={title} onclick={() => align(where)}>{glyph}</button>
        {/each}
      </div>

      {#if layer.type === 'box'}
        <label class="wide"
          >Fill
          <div class="fill">
            <input bind:value={layer.fill} placeholder="#ffffff or $primary" onchange={onCommit} />
            <input
              type="color"
              value={hex(layer.fill)}
              aria-label="Pick a color"
              onchange={(e) => ((layer.fill = e.currentTarget.value), onCommit())}
            />
          </div>
        </label>
        <div class="tokens">
          {#each ['$primary', '$secondary', '$accent'] as tok (tok)}
            <button onclick={() => ((layer.fill = tok), onCommit())}>{tok.slice(1)}</button>
          {/each}
        </div>
        <label class="wide"
          >Corner radius<input
            bind:value={layer.radius}
            placeholder="0, 24px, 50%"
            onchange={onCommit}
          /></label
        >
      {:else if layer.type === 'text'}
        <label class="wide"
          >Text<input
            bind:value={layer.text}
            placeholder="$logoText = school name"
            onchange={onCommit}
          /></label
        >
        {#if graphic}
          <label class="wide"
            >Put data in this line
            <select
              value=""
              onchange={(e) => (addToken('text', e.currentTarget.value), (e.currentTarget.value = ''))}
            >
              <option value="">Pick one…</option>
              {#each TOKEN_GROUPS as g (g.name)}
                <optgroup label={g.name}>
                  {#each g.tokens as [token, label] (token)}<option value={token}>{label}</option>{/each}
                </optgroup>
              {/each}
            </select>
          </label>
        {/if}
        <div class="grid2">
          <label
            >Size (px)<input
              type="number"
              value={size(layer.font, 160)}
              onchange={(e) => setSize('font', +e.currentTarget.value)}
            /></label
          >
          <label
            >Color
            <div class="fill">
              <input bind:value={layer.color} placeholder="$accent" onchange={onCommit} />
              <input
                type="color"
                value={hex(layer.color)}
                aria-label="Pick a text color"
                onchange={(e) => ((layer.color = e.currentTarget.value), onCommit())}
              />
            </div>
          </label>
        </div>

        <span class="label">SECOND LINE</span>
        <label class="wide"
          >Text<input
            value={layer.text2 ?? ''}
            placeholder="Smaller line under the first one"
            onchange={(e) => ((layer.text2 = e.currentTarget.value || undefined), onCommit())}
          /></label
        >
        {#if graphic}
          <label class="wide"
            >Put data in this line
            <select
              value=""
              onchange={(e) => (addToken('text2', e.currentTarget.value), (e.currentTarget.value = ''))}
            >
              <option value="">Pick one…</option>
              {#each TOKEN_GROUPS as g (g.name)}
                <optgroup label={g.name}>
                  {#each g.tokens as [token, label] (token)}<option value={token}>{label}</option>{/each}
                </optgroup>
              {/each}
            </select>
          </label>
        {/if}
        {#if layer.text2}
          <div class="grid2">
            <label
              >Size (px)<input
                type="number"
                value={size(layer.font2, 60)}
                onchange={(e) => setSize('font2', +e.currentTarget.value)}
              /></label
            >
            <label
              >Color
              <div class="fill">
                <input bind:value={layer.color2} placeholder="$accent" onchange={onCommit} />
                <input
                  type="color"
                  value={hex(layer.color2)}
                  aria-label="Pick a second line color"
                  onchange={(e) => ((layer.color2 = e.currentTarget.value), onCommit())}
                />
              </div>
            </label>
          </div>
        {/if}
      {:else}
        <label class="wide"
          >Picture
          <select bind:value={layer.src} onchange={onCommit}>
            {#if graphic}
              <!-- A picture that follows whoever the graphic is about. -->
              <optgroup label="From the teams">
                {#each PICTURE_TOKENS as [token, label] (token)}<option value={token}>{label}</option>{/each}
              </optgroup>
              <optgroup label="Imported">
                {#each assets as a (a.id)}<option value={a.file}>{a.name}</option>{/each}
              </optgroup>
            {:else}
              <option value="$logo">School logo (from ⚙)</option>
              {#each assets as a (a.id)}<option value={a.file}>{a.name}</option>{/each}
            {/if}
          </select>
        </label>
        <div class="row2">
          <label class="file">
            Import an image…
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              onchange={pickImage}
              hidden
            />
          </label>
          <button
            title="Cover the whole screen with it"
            onclick={() => {
              Object.assign(layer, { x: 0, y: 0, w: STAGE_W, h: STAGE_H, fit: 'cover' });
              onCommit();
            }}>Use as background</button
          >
        </div>
        <label class="wide"
          >Fit
          <select bind:value={layer.fit} onchange={onCommit}>
            <option value="contain">Whole picture</option>
            <option value="cover">Fill the box</option>
          </select>
        </label>
      {/if}

      <label class="wide"
        >See-through {Math.round((layer.opacity ?? 1) * 100)}%
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={layer.opacity ?? 1}
          oninput={(e) => (layer.opacity = +e.currentTarget.value)}
          onchange={onCommit}
        />
      </label>
      <p class="hint">
        This is the layer itself. To fade it in or out, use the keyframe's own opacity below.
      </p>

      <span class="label">LEAN · CTRL + DRAG A SIDE</span>
      <div class="grid2">
        <label
          >Sideways°<input
            type="number"
            step="1"
            value={layer.skewX ?? 0}
            onchange={(e) => ((layer.skewX = +e.currentTarget.value || undefined), onCommit())}
          /></label
        >
        <label
          >Up and down°<input
            type="number"
            step="1"
            value={layer.skewY ?? 0}
            onchange={(e) => ((layer.skewY = +e.currentTarget.value || undefined), onCommit())}
          /></label
        >
      </div>

      <label class="wide"
        >Show
        <select
          value={layer.showIf ?? ''}
          onchange={(e) => {
            layer.showIf = (e.currentTarget.value || undefined) as typeof layer.showIf;
            onCommit();
          }}
        >
          <option value="">Always</option>
          <option value="logo">Only when the school has a logo</option>
          <option value="no-logo">Only when there is no logo</option>
        </select>
      </label>
    </fieldset>
  {/if}

  {#if frames}
    <fieldset disabled={locked}>
      <div class="kfhead">
        <span class="label">KEYFRAME</span>
        <button class="add" onclick={addKeyframe} title="Put a keyframe at the playhead"
          >+ at {sel.t} ms</button
        >
      </div>
      {#if !frame}
        <p class="hint">
          {#if animate.on}
            Drag on the stage to record one here, or press <b>+ at {sel.t} ms</b>.
          {:else}
            Click a diamond on the timeline, or turn on <b>Animate</b> and move it.
          {/if}
        </p>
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
                sel.frame = reorderFrame(frames, sel.frame!);
                sel.t = at;
                onCommit();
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
              onchange={onCommit}
            />
          </label>
        </div>

        <div class="quick">
          {#each QUICK as [name, patch] (name)}
            <button
              onclick={() => {
                Object.assign(frame, patch);
                onCommit();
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
            <input bind:value={frame.transform} onchange={onCommit} />
          </label>
        {/if}

        <span class="label">SPEED TO THE NEXT KEYFRAME</span>
        <div class="curves">
          {#each EASING_PRESETS as p (p.id)}
            <button
              class="curve"
              class:on={easingPreset(frame.easing)?.id === p.id}
              title={p.name}
              onclick={() => ((frame.easing = p.css), onCommit())}
            >
              <svg viewBox="0 0 36 24" aria-hidden="true"><path d={curve(p.points)} /></svg>
              <span>{p.name}</span>
            </button>
          {/each}
          {#if !easingPreset(frame.easing)}
            <span class="custom" title={frame.easing}>Custom curve</span>
          {/if}
        </div>

        <button
          class="danger"
          disabled={frames.length <= 1}
          onclick={() => {
            frames.splice(sel.frame!, 1);
            sel.frame = null;
            onCommit();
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
  .grid2,
  .row2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .align {
    display: flex;
    gap: 4px;
  }
  .align button {
    flex: 1;
    padding: 3px 0;
    font-size: 13px;
    line-height: 18px;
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
  .file,
  .row2 button {
    padding: 4px 8px;
    font-size: 11px;
  }
  .file {
    display: block;
    cursor: pointer;
    border: 1px solid var(--line-2);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
    text-align: center;
    line-height: 18px;
  }
  .kfhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .add {
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 600;
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .curves {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px;
  }
  .curve {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    font-size: 11px;
    color: var(--muted);
  }
  .curve.on {
    border-color: var(--accent);
    color: var(--text);
    background: color-mix(in srgb, var(--accent) 14%, var(--panel-2));
  }
  .curve svg {
    width: 30px;
    height: 20px;
    flex: none;
  }
  .curve path {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .custom {
    grid-column: 1 / -1;
    font-size: 11px;
    color: var(--muted);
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
