import { winsNeeded } from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, ScoreModule, silentLogger, type Core } from '../src/index.js';

describe('ScoreModule', () => {
  let core: Core;
  let storage: MemoryStorage;

  async function boot() {
    core = createCore({ modules: [new ScoreModule()], logger: silentLogger, storage });
    await core.start();
  }

  beforeEach(async () => {
    storage = new MemoryStorage();
    await boot();
  });

  const score = () => core.store.get('score');

  it('adds and clamps points', async () => {
    await core.commands.dispatch('score.add', { side: 'a', delta: 2 });
    expect(score().teamA.score).toBe(2);
    await core.commands.dispatch('score.add', { side: 'a', delta: -5 });
    expect(score().teamA.score).toBe(0);
    await core.commands.dispatch('score.set', { side: 'b', score: 999 });
    expect(score().teamB.score).toBe(99);
  });

  it('swaps sides with the scores', async () => {
    await core.commands.dispatch('score.setTeam', { side: 'a', name: 'TAMIU', short: 'DUST' });
    await core.commands.dispatch('score.add', { side: 'a', delta: 2 });
    await core.commands.dispatch('score.swap', undefined);
    expect(score().teamB.name).toBe('TAMIU');
    expect(score().teamB.score).toBe(2);
    expect(score().teamA.score).toBe(0);
  });

  it('resets the scores but keeps the teams', async () => {
    await core.commands.dispatch('score.setTeam', { side: 'a', name: 'TAMIU' });
    await core.commands.dispatch('score.add', { side: 'a', delta: 3 });
    await core.commands.dispatch('score.reset', undefined);
    expect(score().teamA).toMatchObject({ name: 'TAMIU', score: 0 });
  });

  it('refuses a colour that is not a hex value and an even best-of', async () => {
    await expect(core.commands.dispatch('score.setTeam', { side: 'a', color: 'red' })).rejects.toThrow(
      /#C8102E/,
    );
    await expect(core.commands.dispatch('score.setMatch', { bestOf: 2 })).rejects.toThrow(/odd/);
  });

  it('knows how many wins a series needs', () => {
    expect([1, 3, 5, 7].map(winsNeeded)).toEqual([1, 2, 3, 4]);
  });

  it('keeps teams and the match between runs, with the scores', async () => {
    await core.commands.dispatch('score.setTeam', { side: 'b', name: 'UTRGV', color: '#123456' });
    await core.commands.dispatch('score.add', { side: 'b', delta: 1 });
    await core.commands.dispatch('score.setMatch', { bestOf: 5, label: 'Quarterfinal' });
    await core.stop();

    await boot();
    expect(score().teamB).toMatchObject({ name: 'UTRGV', color: '#123456', score: 1 });
    expect(score()).toMatchObject({ bestOf: 5, label: 'Quarterfinal' });
  });
});
