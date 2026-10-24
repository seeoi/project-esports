<script lang="ts">
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';

  let url = $state(app.obs.url);
  let password = $state('');
  const obs = $derived(app.obs);
  const connected = $derived(obs.status === 'connected');
  const onAir = $derived(obs.streaming || obs.recording);

  async function connect(e: SubmitEvent) {
    e.preventDefault();
    // The error is shown in the bar itself, so no toast here. Keep the password if it failed.
    const res = await window.api.command('obs.connect', { url, password });
    if (res.ok) password = '';
  }

  function onProfile(e: Event) {
    void run('obs.setProfile', { name: (e.currentTarget as HTMLSelectElement).value });
  }

  function onCollection(e: Event) {
    void run('obs.setCollection', { name: (e.currentTarget as HTMLSelectElement).value });
  }
</script>

<header>
  <div class="brand">PROJECT ESPORTS</div>

  {#if !connected}
    <form class="connect" onsubmit={connect}>
      <input bind:value={url} size="20" aria-label="OBS WebSocket address" />
      <input
        bind:value={password}
        type="password"
        placeholder="OBS WebSocket password"
        aria-label="OBS WebSocket password"
      />
      <button type="submit" disabled={obs.status === 'connecting'}>
        {obs.status === 'connecting' ? 'Connecting…' : 'Connect OBS'}
      </button>
    </form>
  {:else}
    <div class="obs">
      <span class="dot ok"></span>
      <span>OBS {obs.obsVersion}</span>
      <button class="small" onclick={() => run('obs.disconnect')}>Disconnect</button>
    </div>
    <label class="pick" title={onAir ? "OBS can't change this while streaming or recording" : 'OBS profile'}>
      <span class="label">PROFILE</span>
      <select value={obs.currentProfile} onchange={onProfile} disabled={onAir}>
        {#each obs.profiles as p (p)}<option value={p}>{p}</option>{/each}
      </select>
    </label>
    <label
      class="pick"
      title={onAir ? "Can't change this while streaming or recording" : 'OBS scene collection'}
    >
      <span class="label">SCENES</span>
      <select value={obs.currentCollection} onchange={onCollection} disabled={onAir}>
        {#each obs.collections as c (c)}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <span class="tag" class:live={obs.streaming}>STREAM</span>
    <span class="tag" class:live={obs.recording}>REC</span>
  {/if}

  {#if obs.status === 'error' && obs.error}
    <span class="error">{obs.error}</span>
  {/if}

  <span class="spacer"></span>
  <span class="mono">CPU {app.system.cpu}% · RAM {app.system.memMB} MB</span>
  {#if app.system.serverPort}
    <span class="mono" title="Local server for overlays">:{app.system.serverPort}</span>
  {/if}
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .brand {
    font-weight: 800;
    letter-spacing: 0.16em;
    margin-right: 6px;
  }
  .connect,
  .obs {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--muted);
  }
  .dot.ok {
    background: var(--preview);
    box-shadow: 0 0 8px var(--preview);
  }
  .small {
    padding: 4px 8px;
    font-size: 12px;
  }
  .pick {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .tag {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.1em;
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid var(--line-2);
    color: var(--muted);
  }
  .tag.live {
    color: #fff;
    background: var(--program);
    border-color: var(--program);
  }
  .error {
    color: var(--warn);
    font-size: 13px;
    max-width: 520px;
  }
  .spacer {
    flex: 1;
  }
</style>
