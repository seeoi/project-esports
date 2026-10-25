<script lang="ts">
  import Menu from './components/Menu.svelte';
  import Monitor from './components/Monitor.svelte';
  import OutputBar from './components/OutputBar.svelte';
  import Scenes from './components/Scenes.svelte';
  import ScoreStrip from './components/ScoreStrip.svelte';
  import SideNav from './components/SideNav.svelte';
  import Sources from './components/Sources.svelte';
  import TakePanel from './components/TakePanel.svelte';
  import Toasts from './components/Toasts.svelte';
  import TopBar from './components/TopBar.svelte';
  import Graphics from './components/Graphics.svelte';
  import GraphicsBar from './components/GraphicsBar.svelte';
  import Teams from './components/Teams.svelte';
  import TransitionEditor from './components/TransitionEditor.svelte';
  import { editor } from './lib/editor.svelte.js';
  import { screen } from './lib/screen.svelte.js';
  import { take } from './lib/take.svelte.js';

  // Space = TAKE (only when not typing in a field).
  function onKeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.code !== 'Space' || e.repeat || el.closest('input, select, textarea, button')) return;
    e.preventDefault();
    void take();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="shell">
  <TopBar />
  {#if screen.id === 'live'}<OutputBar />{/if}
  <div class="body">
    <SideNav />
    {#if screen.id === 'live'}
      <main>
        <section class="monitors">
          <Monitor which="preview" label="PREVIEW" />
          <TakePanel />
          <Monitor which="program" label="PROGRAM" />
          <Sources />
        </section>
        <ScoreStrip />
        <GraphicsBar />
        <Scenes />
      </main>
    {:else if screen.id === 'graphics'}
      <Graphics />
    {:else}
      <Teams />
    {/if}
  </div>
  {#if editor.open}<TransitionEditor />{/if}
  <Menu />
  <Toasts />
</div>

<style>
  .shell {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px 16px;
  }
  .monitors {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 264px minmax(0, 1fr) 286px;
    gap: 14px;
    align-items: start;
    min-height: 0;
  }
  /* On a narrower window the sources panel drops under the monitors instead of squashing them. */
  @media (max-width: 1500px) {
    .monitors {
      grid-template-columns: minmax(0, 1fr) 240px minmax(0, 1fr);
    }
    .monitors > :global(section.sources) {
      grid-column: 1 / -1;
    }
  }
</style>
