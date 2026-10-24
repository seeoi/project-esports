import {
  DEFAULT_SCORE,
  MAX_SCORE,
  type ScoreSide,
  type ScoreState,
  type ScoreTeam,
} from '@project-esports/shared';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

const STORAGE_KEY = 'score';
const MAX_BEST_OF = 9;

/**
 * The match score: two teams, their scores, a best-of and a label.
 * Overlays and the caster app read it from the state; the operator changes it with these commands.
 */
export class ScoreModule implements CoreModule {
  readonly id = 'score';
  #ctx!: CoreContext;
  #off: Array<() => void> = [];

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    this.#load();
    const c = ctx.commands;
    this.#off.push(
      c.register('score.setTeam', ({ side, name, short, color }) => {
        const team = { ...this.#team(side) };
        if (name !== undefined) team.name = name.trim().slice(0, 40);
        if (short !== undefined) team.short = short.trim().slice(0, 8);
        if (color !== undefined) {
          if (!/^#[0-9a-f]{6}$/i.test(color))
            throw new CommandError(`"${color}" is not a color like #C8102E`, 'invalid_input');
          team.color = color;
        }
        this.#update(side, team);
      }),
      c.register('score.add', ({ side, delta }) => {
        this.#update(side, { ...this.#team(side), score: clampScore(this.#team(side).score + delta) });
      }),
      c.register('score.set', ({ side, score }) => {
        this.#update(side, { ...this.#team(side), score: clampScore(score) });
      }),
      c.register('score.swap', () => {
        const { teamA, teamB } = this.#state;
        this.#save({ teamA: teamB, teamB: teamA });
      }),
      c.register('score.reset', () => {
        const { teamA, teamB } = this.#state;
        this.#save({ teamA: { ...teamA, score: 0 }, teamB: { ...teamB, score: 0 } });
      }),
      c.register('score.setMatch', ({ bestOf, label }) => {
        const next: Partial<ScoreState> = {};
        if (bestOf !== undefined) {
          const n = Math.round(bestOf);
          if (!Number.isFinite(n) || n < 1 || n > MAX_BEST_OF || n % 2 === 0)
            throw new CommandError('Best of must be an odd number (1, 3, 5, 7…)', 'invalid_input');
          next.bestOf = n;
        }
        if (label !== undefined) next.label = label.trim().slice(0, 60);
        this.#save(next);
      }),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
  }

  get #state(): ScoreState {
    return this.#ctx.store.get('score');
  }

  #team(side: ScoreSide): ScoreTeam {
    return side === 'a' ? this.#state.teamA : this.#state.teamB;
  }

  #update(side: ScoreSide, team: ScoreTeam): void {
    this.#save(side === 'a' ? { teamA: team } : { teamB: team });
  }

  #save(partial: Partial<ScoreState>): void {
    this.#ctx.store.patch('score', partial);
    this.#ctx.storage.set(STORAGE_KEY, this.#state);
  }

  #load(): void {
    const saved = this.#ctx.storage.get<Partial<ScoreState>>(STORAGE_KEY);
    if (!saved) return;
    const team = (t: Partial<ScoreTeam> | undefined, d: ScoreTeam): ScoreTeam => ({
      name: typeof t?.name === 'string' ? t.name.slice(0, 40) : d.name,
      short: typeof t?.short === 'string' ? t.short.slice(0, 8) : d.short,
      color: typeof t?.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : d.color,
      score: typeof t?.score === 'number' ? clampScore(t.score) : 0,
    });
    this.#ctx.store.patch('score', {
      teamA: team(saved.teamA, DEFAULT_SCORE.teamA),
      teamB: team(saved.teamB, DEFAULT_SCORE.teamB),
      bestOf:
        typeof saved.bestOf === 'number' &&
        saved.bestOf >= 1 &&
        saved.bestOf <= MAX_BEST_OF &&
        saved.bestOf % 2
          ? saved.bestOf
          : DEFAULT_SCORE.bestOf,
      label: typeof saved.label === 'string' ? saved.label.slice(0, 60) : '',
    });
  }
}

const clampScore = (n: number) => Math.min(MAX_SCORE, Math.max(0, Math.round(Number.isFinite(n) ? n : 0)));
