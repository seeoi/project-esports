<script lang="ts">
  import Monitor from './components/Monitor.svelte';
  import OutputBar from './components/OutputBar.svelte';
  import Scenes from './components/Scenes.svelte';
  import ScoreStrip from './components/ScoreStrip.svelte';
  import TakePanel from './components/TakePanel.svelte';
  import Toasts from './components/Toasts.svelte';
  import TopBar from './components/TopBar.svelte';
  import TransitionEditor from './components/TransitionEditor.svelte';
  import { editor } from './lib/editor.svelte.js';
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
  <OutputBar />
  <main>
    <section class="monitors">
      <Monitor which="preview" label="PREVIEW" />
      <TakePanel />
      <Monitor which="program" label="PROGRAM" />
    </section>
    <ScoreStrip />
    <Scenes />
  </main>
  {#if editor.open}<TransitionEditor />{/if}
  <Toasts />
</div>

<style>
  .shell {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px 16px;
  }
  .monitors {
    display: grid;
    grid-template-columns: 1fr 264px 1fr;
    gap: 14px;
    align-items: start;
  }
</style>
