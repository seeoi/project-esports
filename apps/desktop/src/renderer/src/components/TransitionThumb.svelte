<script lang="ts">
  import { STAGE_W, TransitionPlayer } from '@project-esports/overlays/engine';
  import { assetBase } from '../lib/assets.js';
  import type { TransitionDef, TransitionTheme } from '@project-esports/shared';

  let { def, theme, width = 120 }: { def: TransitionDef; theme: TransitionTheme; width?: number } = $props();

  let stage: HTMLDivElement;
  let player: TransitionPlayer | null = null;
  let hovering = $state(false);

  // Still frame on the way in (shows the shape); full loop on hover. Thumbnails only animate on
  // hover so they cost nothing while live.
  $effect(() => {
    player ??= new TransitionPlayer(stage, assetBase());
    if (hovering) void player.play(def, theme, { loop: true });
    else player.still(def, theme, Math.round(def.coverFromMs * 0.72));
  });

  $effect(() => () => player?.stop());
</script>

<div
  class="thumb"
  style:width="{width}px"
  style:height="{(width * 9) / 16}px"
  role="presentation"
  onmouseenter={() => (hovering = true)}
  onmouseleave={() => (hovering = false)}
>
  <div class="stage" style:transform="scale({width / STAGE_W})" bind:this={stage}></div>
  {#if def.durationMs === 0}<span class="cut">CUT</span>{/if}
</div>

<style>
  .thumb {
    position: relative;
    overflow: hidden;
    border-radius: 6px;
    background:
      linear-gradient(135deg, #2a2f3a 25%, transparent 25%) 0 0 / 12px 12px,
      #1f232c;
  }
  .stage {
    position: absolute;
    left: 0;
    top: 0;
    width: 1920px;
    height: 1080px;
    transform-origin: 0 0;
  }
  .cut {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-weight: 900;
    letter-spacing: 0.2em;
    color: var(--muted);
    font-size: 13px;
  }
</style>
