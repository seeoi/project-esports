<script lang="ts">
  import type { VideoQuality, VideoSlot } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';
  import { shownFps, videoSupport, videoView } from '../lib/video.svelte.js';
  import SourceStage from './SourceStage.svelte';

  let { which: slot, label }: { which: VideoSlot; label: string } = $props();

  const video = $derived(app.video);
  const feed = $derived(app.video.feeds[slot]);
  const scene = $derived(slot === 'program' ? app.obs.program : app.obs.preview);
  const running = $derived(feed.status !== 'idle' && feed.status !== 'error');

  let source = $state('');
  let quality: VideoQuality = $state('light');

  // Pick the obvious source once sources are found (DistroAV names them "... Preview" / "... Program").
  $effect(() => {
    if (source || !video.sources.length) return;
    const want = slot === 'preview' ? /preview|pvw/i : /program|pgm|main/i;
    source = (video.sources.find((s) => want.test(s.name)) ?? video.sources[0])?.name ?? '';
  });

  const statusText = $derived.by(() => {
    switch (feed.status) {
      case 'live':
        return `${feed.width}×${feed.height} · in ${feed.fpsIn} / shown ${shownFps[slot]} fps`;
      case 'starting':
        return 'starting…';
      case 'waiting':
        return 'waiting for video…';
      case 'error':
        return feed.error ?? 'error';
      default:
        return 'off';
    }
  });

  function start() {
    if (source) void run('video.start', { slot, source, quality });
  }
</script>

<div class="monitor {slot}">
  <div class="head">
    <span class="title">{label}</span>
    <span class="scene">{scene ?? '—'}</span>
    <span class="mono">{statusText}</span>
  </div>

  <div class="screen">
    <canvas use:videoView={slot}></canvas>
    <!-- Boxes to place the sources of this scene, right on the picture. -->
    <SourceStage {scene} />
    {#if !running}
      <div class="empty">
        {#if !videoSupport.webgl}
          Video needs graphics acceleration (update the graphics driver)
        {:else if !video.available}
          NDI is not installed on this computer
        {:else}
          No video · pick a source below
        {/if}
      </div>
    {/if}
  </div>

  {#if video.available}
    <div class="controls">
      <select bind:value={source} aria-label="{label} NDI source">
        <option value="">NDI source…</option>
        {#each video.sources as s (s.name)}<option value={s.name}>{s.name}</option>{/each}
      </select>
      <button
        title="Search NDI sources (3 s)"
        disabled={video.searching}
        onclick={() => run('video.findSources')}
        aria-label="Search NDI sources">{video.searching ? '…' : '⟳'}</button
      >
      <select bind:value={quality} aria-label="Video quality" title="Light uses far less CPU">
        <option value="light">Light</option>
        <option value="full">Full</option>
      </select>
      {#if running}
        <button onclick={() => run('video.stop', { slot })}>Stop</button>
      {:else}
        <button onclick={start} disabled={!source}>Start</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .monitor {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .head {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .title {
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.12em;
  }
  .preview .title {
    color: var(--preview);
  }
  .program .title {
    color: var(--program);
  }
  .scene {
    font-weight: 600;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .screen {
    position: relative;
    aspect-ratio: 16 / 9;
    /* Leave room for the scenes below on 1080p screens. */
    width: min(100%, calc(38vh * 16 / 9));
    align-self: center;
    background: #000;
    border-radius: var(--radius);
    overflow: hidden;
  }
  .preview .screen {
    outline: 2px solid var(--preview);
  }
  .program .screen {
    outline: 2px solid var(--program);
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-size: 13px;
    /* Never in the way of placing sources on the picture. */
    pointer-events: none;
  }
  .controls {
    display: flex;
    gap: 6px;
  }
  .controls select:first-child {
    flex: 1;
    min-width: 0;
  }
</style>
