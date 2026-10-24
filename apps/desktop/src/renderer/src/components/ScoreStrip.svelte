<script lang="ts">
  import { BEST_OF_OPTIONS, winsNeeded, type ScoreSide } from '@project-esports/shared';
  import { run } from '../lib/commands.js';
  import { app } from '../lib/state.svelte.js';

  const sc = $derived(app.score);
  const need = $derived(winsNeeded(sc.bestOf));
  const sides = $derived([
    { side: 'a' as ScoreSide, team: sc.teamA },
    { side: 'b' as ScoreSide, team: sc.teamB },
  ]);
</script>

<div class="strip">
  {#each sides as { side, team } (side)}
    <div class="team" class:right={side === 'b'} class:won={team.score >= need}>
      <input
        class="color"
        type="color"
        value={team.color}
        title="Team color"
        aria-label="Team {side.toUpperCase()} color"
        onchange={(e) => run('score.setTeam', { side, color: e.currentTarget.value })}
      />
      <input
        class="name"
        value={team.name}
        maxlength="40"
        aria-label="Team {side.toUpperCase()} name"
        onchange={(e) => run('score.setTeam', { side, name: e.currentTarget.value })}
      />
      <input
        class="short"
        value={team.short}
        maxlength="8"
        title="Short name"
        aria-label="Team {side.toUpperCase()} short name"
        onchange={(e) => run('score.setTeam', { side, short: e.currentTarget.value })}
      />
      <div class="score">
        <button aria-label="Subtract a point" onclick={() => run('score.add', { side, delta: -1 })}>−</button>
        <span class="num" style:--c={team.color}>{team.score}</span>
        <button aria-label="Add a point" onclick={() => run('score.add', { side, delta: 1 })}>+</button>
      </div>
    </div>
    {#if side === 'a'}<span class="vs">VS</span>{/if}
  {/each}

  <div class="match">
    <select
      value={sc.bestOf}
      title="Best of"
      aria-label="Best of"
      onchange={(e) => run('score.setMatch', { bestOf: +e.currentTarget.value })}
    >
      {#each BEST_OF_OPTIONS as n (n)}<option value={n}>BO{n}</option>{/each}
    </select>
    <input
      class="label-in"
      value={sc.label}
      maxlength="60"
      placeholder="Round / stage"
      aria-label="Match label"
      onchange={(e) => run('score.setMatch', { label: e.currentTarget.value })}
    />
    <button title="Swap sides" aria-label="Swap sides" onclick={() => run('score.swap')}>⇄</button>
    <button title="Scores back to 0" aria-label="Reset scores" onclick={() => run('score.reset')}>⟲</button>
  </div>
</div>

<style>
  .strip {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 8px 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  .team {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
  }
  .team.right {
    flex-direction: row-reverse;
  }
  .color {
    width: 26px;
    height: 26px;
    padding: 1px;
    flex: none;
    cursor: pointer;
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 700;
  }
  .team.right .name {
    text-align: right;
  }
  .short {
    width: 64px;
    flex: none;
    text-transform: uppercase;
    text-align: center;
  }
  .score {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .score button {
    width: 28px;
    padding: 4px 0;
    font-weight: 700;
  }
  .num {
    min-width: 42px;
    text-align: center;
    font-size: 26px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    border-bottom: 3px solid var(--c);
  }
  .won .num {
    color: var(--preview);
  }
  .vs {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.14em;
    color: var(--muted);
  }
  .match {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
    padding-left: 14px;
    border-left: 1px solid var(--line);
  }
  .label-in {
    width: 150px;
  }
</style>
