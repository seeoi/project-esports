import {
  BUILT_IN_GRAPHICS,
  CLIENT_ROLES,
  DEFAULT_THEME,
  graphicProblem,
  graphicTokens,
  type EventMap,
  type GraphicDef,
} from '@project-esports/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createCore,
  GraphicsModule,
  MemoryStorage,
  PeopleModule,
  silentLogger,
  type Core,
} from '../src/index.js';

const lowerThird = () => BUILT_IN_GRAPHICS.find((g) => g.id === 'player-lower-third')!;

describe('built-in graphics', () => {
  it('are valid and keep their keyframes inside their length', () => {
    for (const g of BUILT_IN_GRAPHICS) {
      expect(graphicProblem(g), g.id).toBeNull();
      for (const layer of g.layers) {
        const times = layer.frames.map((f) => f.at);
        expect(times, `${g.id} frames in order`).toEqual([...times].sort((a, b) => a - b));
        expect(Math.max(...times), g.id).toBeLessThanOrEqual(g.durationMs);
      }
    }
  });
});

describe('graphicTokens', () => {
  it('fills in the players and schools, and leaves empty what nobody answers', () => {
    const people = {
      schools: [
        {
          id: 's1',
          name: 'Texas A&M International',
          short: 'TAMIU',
          town: 'Laredo',
          logo: 'tamiu.png',
          colors: { primary: '#C8102E', secondary: '#0B2A5B', accent: '#FFFFFF' },
        },
      ],
      teams: [],
      players: [
        {
          id: 'p1',
          schoolId: 's1',
          handle: 'Zeta',
          fullName: 'Sebastián Z.',
          role: 'Mid',
          photo: 'zeta.png',
        },
      ],
    };
    const score = {
      teamA: { name: 'TAMIU', short: 'TAM', score: 2 },
      teamB: { name: 'UTRGV', short: 'UTR', score: 1 },
      label: 'Semifinal',
      bestOf: 3,
    };
    const tokens = graphicTokens(
      people as never,
      score as never,
      { schoolA: 's1', schoolB: null, players: ['p1'] },
      DEFAULT_THEME,
    );
    expect(tokens['p1.name']).toBe('Zeta');
    expect(tokens['p1.photo']).toBe('zeta.png');
    expect(tokens['p1.color']).toBe('#C8102E');
    expect(tokens['a.logo']).toBe('tamiu.png');
    expect(tokens['score.a']).toBe('2');
    // Nobody is the second school and there is no second player: those come back empty, never as
    // the token itself, so a design can never show "$p2.name" on air.
    expect(tokens['b.name']).toBe('');
    expect(tokens['p2.name']).toBe('');
  });
});

describe('GraphicsModule', () => {
  let core: Core;
  let storage: MemoryStorage;
  let plays: Array<EventMap['graphic.play']>;

  async function boot() {
    core = createCore({
      modules: [new PeopleModule(), new GraphicsModule()],
      logger: silentLogger,
      storage,
    });
    await core.start();
    plays = [];
    core.events.on('graphic.play', (e) => plays.push(e));
  }

  const state = () => core.store.get('graphics');
  const layerOnline = () => core.store.patch('system', { clients: { [CLIENT_ROLES.graphicsLayer]: 1 } });

  beforeEach(async () => {
    storage = new MemoryStorage();
    await boot();
  });

  it('comes with the built-in graphics and nothing on screen', () => {
    expect(state().library.map((g) => g.id)).toEqual(BUILT_IN_GRAPHICS.map((g) => g.id));
    expect(state().showing).toBeNull();
  });

  it('refuses to show anything while the layer is not in OBS', async () => {
    await expect(core.commands.dispatch('graphics.show', { id: lowerThird().id })).rejects.toThrow(
      /not in OBS/i,
    );
  });

  it('shows a graphic, sends what it means with it, and sends it away again', async () => {
    layerOnline();
    const { id: schoolId } = await core.commands.dispatch('people.addSchool', { name: 'TAMIU' });
    const { id: playerId } = await core.commands.dispatch('people.addPlayer', { schoolId, handle: 'Zeta' });
    await core.commands.dispatch('graphics.setContext', { schoolA: schoolId, players: [playerId] });

    await core.commands.dispatch('graphics.show', { id: lowerThird().id });
    expect(state().showing?.id).toBe(lowerThird().id);
    expect(plays).toHaveLength(1);
    expect(plays[0]!.act).toBe('in');
    // The overlay never looks anything up: the answer travels with the graphic.
    expect(plays[0]!.tokens['p1.name']).toBe('Zeta');

    await core.commands.dispatch('graphics.hide', {});
    expect(state().showing).toBeNull();
    expect(plays[1]!.act).toBe('out');
  });

  it('only sends away the graphic that is asked for', async () => {
    layerOnline();
    await core.commands.dispatch('graphics.show', { id: 'vs-card' });
    await core.commands.dispatch('graphics.hide', { id: 'player-lower-third' });
    expect(state().showing?.id).toBe('vs-card');
  });

  it('copies a built-in graphic instead of changing it, and keeps it between runs', async () => {
    const mine: GraphicDef = { ...structuredClone(lowerThird()), name: 'Mine' };
    const { id } = await core.commands.dispatch('graphics.save', { def: mine });
    expect(id).not.toBe(lowerThird().id);
    expect(state().library.find((g) => g.id === lowerThird().id)!.name).toBe(lowerThird().name);

    await boot();
    const kept = state().library.find((g) => g.id === id);
    expect(kept?.name).toBe('Mine');
    expect(kept?.builtIn).toBe(false);
  });

  it('will not delete a built-in graphic', async () => {
    await expect(core.commands.dispatch('graphics.delete', { id: lowerThird().id })).rejects.toThrow(
      /can not be deleted/i,
    );
  });

  it('refuses a design with a picture that is neither imported nor a token', async () => {
    const broken: GraphicDef = {
      ...structuredClone(lowerThird()),
      layers: [
        {
          type: 'image',
          src: 'nowhere.png',
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          frames: [{ at: 0, opacity: 1 }],
        },
      ],
    };
    await expect(core.commands.dispatch('graphics.save', { def: broken })).rejects.toThrow(/not imported/i);
  });

  it('refuses players and schools that are not in the list', async () => {
    await expect(core.commands.dispatch('graphics.setContext', { schoolA: 'nope' })).rejects.toThrow(
      /not in the list/i,
    );
    await expect(core.commands.dispatch('graphics.setContext', { players: ['nope'] })).rejects.toThrow(
      /not in the list/i,
    );
  });

  it('forgets a player that was deleted from the teams', async () => {
    const { id: schoolId } = await core.commands.dispatch('people.addSchool', { name: 'TAMIU' });
    const { id: playerId } = await core.commands.dispatch('people.addPlayer', { schoolId, handle: 'Zeta' });
    await core.commands.dispatch('graphics.setContext', { schoolA: schoolId, players: [playerId] });
    await core.commands.dispatch('people.removePlayer', { id: playerId });
    // Straight away, not only after a restart.
    expect(state().context.players).toEqual([]);
    await core.commands.dispatch('people.removeSchool', { id: schoolId });
    expect(state().context.schoolA).toBeNull();
  });
});
