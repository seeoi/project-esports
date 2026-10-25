import { rosterOf } from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCore, MemoryStorage, PeopleModule, silentLogger, type Core } from '../src/index.js';

describe('PeopleModule', () => {
  let core: Core;
  let storage: MemoryStorage;

  async function boot() {
    core = createCore({ modules: [new PeopleModule()], logger: silentLogger, storage });
    await core.start();
  }

  beforeEach(async () => {
    storage = new MemoryStorage();
    await boot();
  });

  const people = () => core.store.get('people');
  const addSchool = () => core.commands.dispatch('people.addSchool', { name: 'Texas A&M International' });

  it('adds a school with a short name and the default colors', async () => {
    const { id } = await core.commands.dispatch('people.addSchool', {
      name: 'Texas A&M International',
      short: 'tamiu',
    });
    expect(people().schools[0]).toMatchObject({
      id,
      name: 'Texas A&M International',
      short: 'TAMIU',
      logo: null,
    });
    expect(people().schools[0]?.colors.primary).toMatch(/^#/);
  });

  it('refuses a school with no name and a color that is not one', async () => {
    await expect(core.commands.dispatch('people.addSchool', { name: '  ' })).rejects.toThrow(/name/i);
    const { id } = await addSchool();
    await expect(
      core.commands.dispatch('people.updateSchool', { id, colors: { primary: 'red' } as never }),
    ).rejects.toThrow(/#C8102E/);
  });

  it('keeps a team and its roster in order', async () => {
    const school = await addSchool();
    const team = await core.commands.dispatch('people.addTeam', {
      schoolId: school.id,
      game: 'valorant',
    });
    const a = await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Zeta' });
    const b = await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Rook' });

    for (const p of [a, b]) {
      await core.commands.dispatch('people.setRoster', { teamId: team.id, playerId: p.id, inTeam: true });
    }
    expect(rosterOf(people(), team.id).map((p) => p.handle)).toEqual(['Zeta', 'Rook']);

    await core.commands.dispatch('people.moveInRoster', { teamId: team.id, playerId: b.id, by: -1 });
    expect(rosterOf(people(), team.id).map((p) => p.handle)).toEqual(['Rook', 'Zeta']);

    await core.commands.dispatch('people.setRoster', { teamId: team.id, playerId: a.id, inTeam: false });
    expect(rosterOf(people(), team.id).map((p) => p.handle)).toEqual(['Rook']);
  });

  it('will not put a player in a team from another school', async () => {
    const mine = await addSchool();
    const theirs = await core.commands.dispatch('people.addSchool', { name: 'UTRGV' });
    const team = await core.commands.dispatch('people.addTeam', { schoolId: mine.id, game: 'valorant' });
    const player = await core.commands.dispatch('people.addPlayer', {
      schoolId: theirs.id,
      handle: 'Visitor',
    });
    await expect(
      core.commands.dispatch('people.setRoster', { teamId: team.id, playerId: player.id, inTeam: true }),
    ).rejects.toThrow(/another school/);
  });

  it('takes a player out of every roster when they leave', async () => {
    const school = await addSchool();
    const team = await core.commands.dispatch('people.addTeam', { schoolId: school.id, game: 'valorant' });
    const player = await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Zeta' });
    await core.commands.dispatch('people.setRoster', { teamId: team.id, playerId: player.id, inTeam: true });

    await core.commands.dispatch('people.removePlayer', { id: player.id });
    expect(people().players).toEqual([]);
    expect(people().teams[0]?.roster).toEqual([]);
  });

  it('removes a school with its teams and players', async () => {
    const school = await addSchool();
    await core.commands.dispatch('people.addTeam', { schoolId: school.id, game: 'valorant' });
    await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Zeta' });

    await core.commands.dispatch('people.removeSchool', { id: school.id });
    expect(people()).toEqual({ schools: [], teams: [], players: [] });
  });

  it('only takes photos that were imported', async () => {
    const school = await addSchool();
    const player = await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Zeta' });
    await expect(
      core.commands.dispatch('people.updatePlayer', { id: player.id, photo: 'nope.png' }),
    ).rejects.toThrow(/not imported/);

    core.store.patch('assets', {
      items: [
        { id: 'a1', name: 'zeta.png', file: 'a1.png', mime: 'image/png', bytes: 1, width: 1, height: 1 },
      ],
    });
    await core.commands.dispatch('people.updatePlayer', { id: player.id, photo: 'a1.png' });
    expect(people().players[0]?.photo).toBe('a1.png');
  });

  it('keeps everything between runs, and drops what points at nothing', async () => {
    const school = await addSchool();
    const team = await core.commands.dispatch('people.addTeam', { schoolId: school.id, game: 'valorant' });
    const player = await core.commands.dispatch('people.addPlayer', { schoolId: school.id, handle: 'Zeta' });
    await core.commands.dispatch('people.setRoster', { teamId: team.id, playerId: player.id, inTeam: true });
    await core.stop();

    await boot();
    expect(people().schools).toHaveLength(1);
    expect(rosterOf(people(), team.id).map((p) => p.handle)).toEqual(['Zeta']);

    // A settings file left with a team of a school that is gone must not come back.
    storage.set('people', {
      schools: [],
      teams: [{ id: 't-x', schoolId: 'gone', game: 'valorant', name: 'X', roster: ['p-x'] }],
      players: [{ id: 'p-x', schoolId: 'gone', handle: 'Ghost' }],
    });
    await core.stop();
    await boot();
    expect(people()).toEqual({ schools: [], teams: [], players: [] });
  });
});
