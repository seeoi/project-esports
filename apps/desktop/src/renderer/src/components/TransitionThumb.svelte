<script lang="ts">
  import { STAGE_W, TransitionPlayer, type Playable, type Tokens } from '@project-esports/overlays/engine';
  import { assetBase } from '../lib/assets.js';
  import type { TransitionTheme } from '@project-esports/shared';

  // A transition or a graphic: the same engine draws both, so one thumbnail shows either.
  let {
    def,
    theme,
    width = 120,
    tokens,
    placeholders = false,
    rolling = false,
  }: {
    def: Playable & { coverFromMs?: number };
    theme: TransitionTheme;
    width?: number;
    /** What the `$tokens` in a graphic mean right now. */
    tokens?: Tokens;
    /** Show a silhouette where a photo is missing. */
    placeholders?: boolean;
    /** Keep it running without having to hover (the rehearsal window). */
    rolling?: boolean;
  } = $props();

  let stage: HTMLDivElement;
  let player: TransitionPlayer | null = null;
  let hovering = $state(false);

  // Still frame on the way in (shows the shape); full loop on hover. Thumbnails only animate on
  // hover so they cost nothing while live.
  $effect(() => {
    player ??= new TransitionPlayer(stage, assetBase());
    player.tokens = tokens;
    player.placeholders = placeholders;
    // A transition is shown on its way in; a graphic is shown finished, the way it sits on screen.
    const at = def.coverFromMs === undefined ? def.durationMs : Math.round(def.coverFromMs * 0.72);
    if (hovering || rolling) void player.play(def, theme, { loop: true });
    else player.still(def, theme, at);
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
