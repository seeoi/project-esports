<script lang="ts">
  import { DEVICE_PROPERTY, type SourceItem } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { toast } from '../lib/toasts.svelte.js';

  let { item }: { item: SourceItem } = $props();

  let settings = $state<Record<string, unknown>>({});
  let options = $state<Array<{ value: string; label: string }>>([]);
  let loaded = $state<string | null>(null);

  /**
   * What this panel is showing. The scene is read again on every change in OBS, which hands us a
   * new object for the same source several times a second: without this the fields would be wiped
   * and rebuilt each time, and a list could never be used for long enough to pick from it.
   */
  let showing = '';

  $effect(() => {
    const name = item.name;
    const kind = item.kind;
    if (name === showing) return; // same source, just re-read: leave the fields alone
    showing = name;
    let current = true;
    loaded = null;
    settings = {};
    options = [];
    void (async () => {
      // Asked quietly: a source that was renamed or removed while the answer was on its way is
      // not something to shout about.
      const got = await window.api.command('sources.settings', { name });
      if (!current || !got.ok) return;
      settings = got.data.settings;
      loaded = name;
      if (DEVICE_PROPERTY[kind]) {
        const list = await window.api.command('sources.options', { name });
        if (current && list.ok) options = list.data;
      }
    })();
    return () => (current = false);
  });

  /** Change one setting in OBS (and keep what is on screen in step). */
  async function set(key: string, value: unknown) {
    settings = { ...settings, [key]: value };
    await run('sources.setSettings', { name: item.name, settings: { [key]: value } });
  }

  const str = (key: string, fallback = '') =>
    typeof settings[key] === 'string' ? (settings[key] as string) : fallback;
  const num = (key: string, fallback = 0) =>
    typeof settings[key] === 'number' ? (settings[key] as number) : fallback;
  const bool = (key: string) => settings[key] === true;

  /** OBS keeps colors as one number, with the red and blue the other way round. */
  const toHex = (value: unknown): string => {
    const n = typeof value === 'number' ? value : 0xffffff;
    const r = n & 0xff;
    const g = (n >> 8) & 0xff;
    const b = (n >> 16) & 0xff;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
  const fromHex = (hex: string): number => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (0xff << 24) | (b << 16) | (g << 8) | r;
  };

  /** The text size lives inside the font settings. */
  const font = $derived((settings.font ?? {}) as { face?: string; size?: number; style?: string });
  const setFont = (part: Partial<{ face: string; size: number; style: string }>) =>
    set('font', { face: 'Arial', size: 96, style: 'Bold', ...font, ...part });

  async function pick(key: string, what: 'video' | 'image') {
    const filters =
      what === 'video'
        ? [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }]
        : [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }];
    const got = await run('system.pickFile', { title: `Pick a ${what}`, filters });
    if (got?.path) await set(key, got.path);
    else if (got && !got.path) toast('Nothing picked.');
  }

  const deviceLabel = $derived(
    item.type === 'screen'
      ? 'Monitor'
      : item.type === 'window'
        ? 'Window'
        : item.type === 'game'
          ? 'Game'
          : item.type === 'ndi'
            ? 'NDI source'
            : 'Device',
  );
  const deviceKey = $derived(DEVICE_PROPERTY[item.kind] ?? '');
</script>

<div class="props">
  <span class="label">{item.name}</span>

  {#if loaded !== item.name}
    <p class="hint">Reading…</p>
  {:else}
    {#if item.type === 'text'}
      <label
        >Text
        <textarea rows="2" value={str('text')} onchange={(e) => set('text', e.currentTarget.value)}
        ></textarea>
      </label>
      <div class="two">
        <label
          >Size
          <input
            type="number"
            min="8"
            max="400"
            value={font.size ?? 96}
            onchange={(e) => setFont({ size: +e.currentTarget.value })}
          />
        </label>
        <label
          >Color
          <input
            type="color"
            value={toHex(settings.color ?? settings.color1)}
            onchange={(e) => set('color', fromHex(e.currentTarget.value))}
          />
        </label>
      </div>
    {:else if item.type === 'video'}
      <label
        >File
        <div class="file">
          <input value={str('local_file')} readonly title={str('local_file')} />
          <button onclick={() => pick('local_file', 'video')}>Browse…</button>
        </div>
      </label>
      <label class="check"
        ><input
          type="checkbox"
          checked={bool('looping')}
          onchange={(e) => set('looping', e.currentTarget.checked)}
        />
        Play it again and again</label
      >
      <label class="check"
        ><input
          type="checkbox"
          checked={bool('restart_on_activate')}
          onchange={(e) => set('restart_on_activate', e.currentTarget.checked)}
        /> Start over every time the scene shows</label
      >
    {:else if item.type === 'image'}
      <label
        >File
        <div class="file">
          <input value={str('file')} readonly title={str('file')} />
          <button onclick={() => pick('file', 'image')}>Browse…</button>
        </div>
      </label>
    {:else if item.type === 'web'}
      <label
        >Address
        <input value={str('url')} onchange={(e) => set('url', e.currentTarget.value)} />
      </label>
      <div class="two">
        <label
          >Width<input
            type="number"
            value={num('width', 1920)}
            onchange={(e) => set('width', +e.currentTarget.value)}
          /></label
        >
        <label
          >Height<input
            type="number"
            value={num('height', 1080)}
            onchange={(e) => set('height', +e.currentTarget.value)}
          /></label
        >
      </div>
    {/if}

    {#if deviceKey}
      <label
        >{deviceLabel}
        {#if options.length}
          <select value={str(deviceKey)} onchange={(e) => set(deviceKey, e.currentTarget.value)}>
            <option value="">Pick one…</option>
            {#each options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
          </select>
        {:else}
          <input value={str(deviceKey)} onchange={(e) => set(deviceKey, e.currentTarget.value)} />
        {/if}
      </label>
    {/if}

    <span class="label">PLACE</span>
    <div class="four">
      <label
        >X<input
          type="number"
          value={item.rect.x}
          onchange={(e) =>
            run('sources.setRect', { id: item.id, rect: { ...item.rect, x: +e.currentTarget.value } })}
        /></label
      >
      <label
        >Y<input
          type="number"
          value={item.rect.y}
          onchange={(e) =>
            run('sources.setRect', { id: item.id, rect: { ...item.rect, y: +e.currentTarget.value } })}
        /></label
      >
      <label
        >W<input
          type="number"
          value={item.rect.w}
          onchange={(e) =>
            run('sources.setRect', { id: item.id, rect: { ...item.rect, w: +e.currentTarget.value } })}
        /></label
      >
      <label
        >H<input
          type="number"
          value={item.rect.h}
          onchange={(e) =>
            run('sources.setRect', { id: item.id, rect: { ...item.rect, h: +e.currentTarget.value } })}
        /></label
      >
    </div>
    <div class="row">
      <button onclick={() => run('sources.fit', { id: item.id })}>Fit to screen</button>
      <button onclick={() => run('sources.duplicate', { id: item.id })}>Duplicate</button>
      {#if item.size.w}<span class="mono">{item.size.w}×{item.size.h}</span>{/if}
    </div>
  {/if}
</div>

<style>
  .props {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 8px;
    border-radius: 8px;
    background: var(--panel);
    border: 1px solid var(--line);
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
  select,
  textarea {
    padding: 4px 6px;
    font-size: 12px;
    min-width: 0;
    font-family: inherit;
    resize: vertical;
  }
  input[type='color'] {
    padding: 1px;
    height: 26px;
    cursor: pointer;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .four {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }
  .file {
    display: flex;
    gap: 4px;
  }
  .file input {
    flex: 1;
  }
  .file button,
  .row button {
    padding: 4px 8px;
    font-size: 11px;
    white-space: nowrap;
  }
  .check {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
