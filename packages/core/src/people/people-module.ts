import {
  DEFAULT_COLORS,
  emptyPeople,
  MAX_PLAYERS_PER_SCHOOL,
  MAX_SCHOOLS,
  type PeopleState,
  type Player,
  type School,
  type Team,
} from '@project-esports/shared';
import { randomBytes } from 'node:crypto';
import { CommandError } from '../commands.js';
import type { CoreContext, CoreModule } from '../module.js';

const STORAGE_KEY = 'people';
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Schools, their teams per game, and the players.
 *
 * It is plain data the whole app reads: the score strip, the graphics on air and, later, the
 * schedule and the brackets. It is kept in the app's settings file for now; the shape is ready for
 * a database when there is more of it than one season.
 */
export class PeopleModule implements CoreModule {
  readonly id = 'people';
  #ctx!: CoreContext;
  #off: Array<() => void> = [];

  start(ctx: CoreContext): void {
    this.#ctx = ctx;
    this.#load();
    const c = ctx.commands;
    this.#off.push(
      c.register('people.addSchool', ({ name, short }) => this.addSchool(name, short)),
      c.register('people.updateSchool', (input) => this.updateSchool(input)),
      c.register('people.removeSchool', ({ id }) => this.removeSchool(id)),

      c.register('people.addTeam', ({ schoolId, game, name }) => this.addTeam(schoolId, game, name)),
      c.register('people.updateTeam', (input) => this.updateTeam(input)),
      c.register('people.removeTeam', ({ id }) => {
        this.#save({ teams: this.#state.teams.filter((t) => t.id !== id) });
      }),

      c.register('people.addPlayer', ({ schoolId, handle }) => this.addPlayer(schoolId, handle)),
      c.register('people.updatePlayer', (input) => this.updatePlayer(input)),
      c.register('people.removePlayer', ({ id }) => this.removePlayer(id)),
      c.register('people.setRoster', (input) => this.setRoster(input)),
      c.register('people.moveInRoster', (input) => this.moveInRoster(input)),
    );
  }

  stop(): void {
    this.#off.forEach((off) => off());
    this.#off = [];
  }

  // ---------- schools ----------

  addSchool(name: string, short?: string): { id: string } {
    const clean = this.#text(name, 60, 'Give the school a name.');
    if (this.#state.schools.length >= MAX_SCHOOLS)
      throw new CommandError('That is a lot of schools already.', 'refused');
    const school: School = {
      id: id('s'),
      name: clean,
      short: (short?.trim() || clean).slice(0, 12).toUpperCase(),
      colors: { ...DEFAULT_COLORS },
      logo: null,
      town: '',
    };
    this.#save({ schools: [...this.#state.schools, school] });
    return { id: school.id };
  }

  updateSchool(input: { id: string } & Partial<Omit<School, 'id'>>): void {
    const school = this.#school(input.id);
    const next: School = { ...school };
    if (input.name !== undefined) next.name = this.#text(input.name, 60, 'Give the school a name.');
    if (input.short !== undefined) next.short = input.short.trim().slice(0, 12);
    if (input.town !== undefined) next.town = input.town.trim().slice(0, 60);
    if (input.logo !== undefined) next.logo = this.#asset(input.logo);
    if (input.colors) {
      next.colors = { ...school.colors };
      for (const key of ['primary', 'secondary', 'accent'] as const) {
        const value = input.colors[key];
        if (value === undefined) continue;
        if (!HEX.test(value))
          throw new CommandError(`"${value}" is not a color like #C8102E`, 'invalid_input');
        next.colors[key] = value;
      }
    }
    this.#save({ schools: this.#state.schools.map((s) => (s.id === next.id ? next : s)) });
  }

  /** A school goes with its teams and its players: nothing is left pointing at nothing. */
  removeSchool(id: string): void {
    this.#school(id);
    this.#save({
      schools: this.#state.schools.filter((s) => s.id !== id),
      teams: this.#state.teams.filter((t) => t.schoolId !== id),
      players: this.#state.players.filter((p) => p.schoolId !== id),
    });
  }

  // ---------- teams ----------

  addTeam(schoolId: string, game: string, name?: string): { id: string } {
    const school = this.#school(schoolId);
    const clean = this.#text(game, 40, 'Say which game this team plays.');
    const team: Team = {
      id: id('t'),
      schoolId,
      game: clean,
      name: name?.trim().slice(0, 60) || school.short,
      roster: [],
    };
    this.#save({ teams: [...this.#state.teams, team] });
    return { id: team.id };
  }

  updateTeam(input: { id: string } & Partial<Omit<Team, 'id' | 'schoolId'>>): void {
    const team = this.#team(input.id);
    const next: Team = { ...team };
    if (input.game !== undefined) next.game = this.#text(input.game, 40, 'Say which game this team plays.');
    if (input.name !== undefined) next.name = input.name.trim().slice(0, 60);
    if (input.roster) next.roster = input.roster.filter((p) => this.#state.players.some((x) => x.id === p));
    this.#save({ teams: this.#state.teams.map((t) => (t.id === next.id ? next : t)) });
  }

  // ---------- players ----------

  addPlayer(schoolId: string, handle: string): { id: string } {
    this.#school(schoolId);
    const clean = this.#text(handle, 40, 'Give the player a name.');
    const mine = this.#state.players.filter((p) => p.schoolId === schoolId);
    if (mine.length >= MAX_PLAYERS_PER_SCHOOL)
      throw new CommandError('That school has a lot of players already.', 'refused');
    const player: Player = {
      id: id('p'),
      schoolId,
      handle: clean,
      fullName: '',
      role: '',
      photo: null,
      saying: '',
      note: '',
    };
    this.#save({ players: [...this.#state.players, player] });
    return { id: player.id };
  }

  updatePlayer(input: { id: string } & Partial<Omit<Player, 'id' | 'schoolId'>>): void {
    const player = this.#player(input.id);
    const next: Player = { ...player };
    if (input.handle !== undefined) next.handle = this.#text(input.handle, 40, 'Give the player a name.');
    if (input.fullName !== undefined) next.fullName = input.fullName.trim().slice(0, 80);
    if (input.role !== undefined) next.role = input.role.trim().slice(0, 40);
    if (input.saying !== undefined) next.saying = input.saying.trim().slice(0, 60);
    if (input.note !== undefined) next.note = input.note.trim().slice(0, 300);
    if (input.photo !== undefined) next.photo = this.#asset(input.photo);
    this.#save({ players: this.#state.players.map((p) => (p.id === next.id ? next : p)) });
  }

  /** A player who leaves is taken out of every roster too. */
  removePlayer(id: string): void {
    this.#player(id);
    this.#save({
      players: this.#state.players.filter((p) => p.id !== id),
      teams: this.#state.teams.map((t) => ({ ...t, roster: t.roster.filter((p) => p !== id) })),
    });
  }

  setRoster({ teamId, playerId, inTeam }: { teamId: string; playerId: string; inTeam: boolean }): void {
    const team = this.#team(teamId);
    const player = this.#player(playerId);
    if (inTeam && player.schoolId !== team.schoolId)
      throw new CommandError('That player is from another school.', 'invalid_input');
    const roster = team.roster.filter((p) => p !== playerId);
    if (inTeam) roster.push(playerId);
    this.#save({ teams: this.#state.teams.map((t) => (t.id === teamId ? { ...t, roster } : t)) });
  }

  moveInRoster({ teamId, playerId, by }: { teamId: string; playerId: string; by: number }): void {
    const team = this.#team(teamId);
    const at = team.roster.indexOf(playerId);
    if (at < 0) return;
    const to = Math.min(team.roster.length - 1, Math.max(0, at + by));
    if (to === at) return;
    const roster = [...team.roster];
    const [moved] = roster.splice(at, 1);
    roster.splice(to, 0, moved!);
    this.#save({ teams: this.#state.teams.map((t) => (t.id === teamId ? { ...t, roster } : t)) });
  }

  // ---------- internals ----------

  get #state(): PeopleState {
    return this.#ctx.store.get('people');
  }

  #school(id: string): School {
    const school = this.#state.schools.find((s) => s.id === id);
    if (!school) throw new CommandError('That school is gone.', 'invalid_input');
    return school;
  }

  #team(id: string): Team {
    const team = this.#state.teams.find((t) => t.id === id);
    if (!team) throw new CommandError('That team is gone.', 'invalid_input');
    return team;
  }

  #player(id: string): Player {
    const player = this.#state.players.find((p) => p.id === id);
    if (!player) throw new CommandError('That player is gone.', 'invalid_input');
    return player;
  }

  #text(value: string, max: number, missing: string): string {
    const clean = (value ?? '').trim();
    if (!clean) throw new CommandError(missing, 'invalid_input');
    return clean.slice(0, max);
  }

  /** Photos and logos are files the assets module imported; anything else is refused. */
  #asset(file: string | null): string | null {
    if (file === null) return null;
    const known = this.#ctx.store.get('assets').items.some((a) => a.file === file);
    if (!known) throw new CommandError('That image is not imported.', 'invalid_input');
    return file;
  }

  #save(partial: Partial<PeopleState>): void {
    this.#ctx.store.patch('people', partial);
    this.#ctx.storage.set(STORAGE_KEY, this.#state);
  }

  #load(): void {
    const saved = this.#ctx.storage.get<Partial<PeopleState>>(STORAGE_KEY);
    if (!saved) return;
    const base = emptyPeople();
    const schools = (Array.isArray(saved.schools) ? saved.schools : []).filter(
      (s): s is School => !!s?.id && typeof s.name === 'string',
    );
    const players = (Array.isArray(saved.players) ? saved.players : []).filter(
      (p): p is Player => !!p?.id && schools.some((s) => s.id === p.schoolId),
    );
    const teams = (Array.isArray(saved.teams) ? saved.teams : [])
      .filter((t): t is Team => !!t?.id && schools.some((s) => s.id === t.schoolId))
      .map((t) => ({ ...t, roster: (t.roster ?? []).filter((id) => players.some((p) => p.id === id)) }));
    this.#ctx.store.patch('people', { ...base, schools, players, teams });
  }
}

const id = (prefix: string) => `${prefix}-${randomBytes(5).toString('hex')}`;
