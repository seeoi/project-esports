<script lang="ts">
  import { goTo, screen, type ScreenId } from '../lib/screen.svelte.js';
  import { app } from '../lib/state.svelte.js';

  const people = $derived(app.people);
  const showing = $derived(!!app.graphics.showing);

  /** Each screen with its icon and, when it helps, how much is in it. */
  const screens: Array<{ id: ScreenId; name: string; icon: string; hint: string }> = [
    { id: 'live', name: 'Live', icon: '⏺', hint: 'Run the show' },
    { id: 'graphics', name: 'Graphics', icon: '✦', hint: 'Lower thirds, VS cards and player screens' },
    { id: 'teams', name: 'Teams', icon: '👥', hint: 'Schools, teams and players' },
  ];
</script>

<nav>
  {#each screens as s (s.id)}
    <button class:on={screen.id === s.id} title={s.hint} onclick={() => goTo(s.id)}>
      <span class="ico">{s.icon}</span>
      <span class="name">{s.name}</span>
      {#if s.id === 'teams' && people.schools.length}
        <span class="count">{people.schools.length}</span>
      {/if}
      {#if s.id === 'graphics' && showing}
        <span class="count live" title="A graphic is on screen">● on</span>
      {/if}
    </button>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 8px;
    width: 92px;
    background: var(--panel);
    border-right: 1px solid var(--line);
  }
  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 9px 4px;
    border-color: transparent;
    background: none;
    color: var(--muted);
  }
  button.on {
    color: var(--text);
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--panel-2));
  }
  .ico {
    font-size: 17px;
    line-height: 1;
  }
  .name {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .count {
    font-size: 10px;
    padding: 0 5px;
    border-radius: 7px;
    background: var(--panel-2);
  }
  .count.live {
    background: var(--program);
    color: #fff;
    font-weight: 700;
  }
</style>
