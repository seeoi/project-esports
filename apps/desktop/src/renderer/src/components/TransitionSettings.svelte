<script lang="ts">
  import { PACE_MAX, PACE_MIN } from '@project-esports/shared';
  import { assetUrl, importImage } from '../lib/assets.js';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';

  const tr = $derived(app.transitions);

  const color = (key: 'primary' | 'secondary' | 'accent') => (e: Event) =>
    run('transitions.setTheme', { [key]: (e.currentTarget as HTMLInputElement).value });

  /** The logo replaces the school name in every transition that shows one. */
  async function pickLogo(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const asset = await importImage(file);
    if (asset) void run('transitions.setTheme', { logo: asset.file });
  }
</script>

<div class="settings">
  <div class="group">
    <span class="label">SCHOOL</span>
    <label class="row">
      <span>Name</span>
      <input
        value={tr.theme.logoText}
        maxlength="24"
        onchange={(e) => run('transitions.setTheme', { logoText: e.currentTarget.value })}
      />
    </label>
    <div class="logo">
      {#if tr.theme.logo}
        <img src={assetUrl(tr.theme.logo)} alt="School logo" />
        <button onclick={() => run('transitions.setTheme', { logo: null })}>Use the name instead</button>
      {:else}
        <label class="file">
          Use a logo image…
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            onchange={pickLogo}
            hidden
          />
        </label>
      {/if}
    </div>
    <div class="colors">
      <label title="Primary"
        ><input type="color" value={tr.theme.primary} onchange={color('primary')} /></label
      >
      <label title="Secondary"
        ><input type="color" value={tr.theme.secondary} onchange={color('secondary')} /></label
      >
      <label title="Accent"><input type="color" value={tr.theme.accent} onchange={color('accent')} /></label>
    </div>
  </div>

  <div class="group">
    <span class="label">SPEED</span>
    <label class="row">
      <span>Faster</span>
      <input
        type="range"
        min={PACE_MIN}
        max={PACE_MAX}
        step="0.05"
        value={tr.pace}
        onchange={(e) => run('transitions.setPace', { pace: +e.currentTarget.value })}
        aria-label="Transition length"
      />
      <span>Slower</span>
    </label>
    <p class="hint">Every transition plays at {tr.pace.toFixed(2)}× its designed length.</p>
  </div>

  <div class="group">
    <span class="label">OBS DELAY</span>
    <label class="row">
      <input
        type="checkbox"
        checked={tr.obsDelay.auto}
        onchange={(e) => run('transitions.setObsDelay', { auto: e.currentTarget.checked })}
      />
      <span>Measure on every TAKE</span>
    </label>
    <label class="row">
      <span>Manual</span>
      <input
        type="number"
        min="0"
        max="500"
        step="5"
        value={tr.obsDelay.manualMs}
        disabled={tr.obsDelay.auto}
        onchange={(e) => run('transitions.setObsDelay', { manualMs: +e.currentTarget.value })}
      />
      <span>ms</span>
    </label>
    <p class="hint">
      Measured: {tr.obsDelay.measuredMs ?? '—'} ms. The cut is sent this much earlier so it lands while the animation
      covers the screen.
    </p>
  </div>
</div>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 10px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .row input:not([type='checkbox']) {
    flex: 1;
    min-width: 0;
    padding: 4px 6px;
  }
  .logo {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .logo img {
    height: 34px;
    max-width: 90px;
    object-fit: contain;
    background: rgb(255 255 255 / 0.06);
    border-radius: 4px;
    padding: 2px;
  }
  .logo button,
  .file {
    font-size: 11px;
    padding: 4px 8px;
  }
  .file {
    cursor: pointer;
    border: 1px solid var(--line-2);
    border-radius: 8px;
    background: var(--panel-2);
    color: var(--text);
  }
  .colors {
    display: flex;
    gap: 6px;
  }
  .colors input {
    width: 100%;
    height: 28px;
    padding: 2px;
    cursor: pointer;
  }
  .colors label {
    flex: 1;
  }
  .hint {
    margin: 0;
    font-size: 11px;
    color: var(--muted);
  }
</style>
