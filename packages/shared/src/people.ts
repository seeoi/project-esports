/**
 * Who plays: schools, their teams per game, and the players.
 *
 * This is the data every graphic ends up showing — a lower third with a player's photo, a VS card
 * with two schools, a roster. Everything here is stored by the app itself, not by OBS.
 */

export interface SchoolColors {
  primary: string;
  secondary: string;
  accent: string;
}

export interface School {
  id: string;
  name: string;
  /** What fits on screen: "TAMIU". */
  short: string;
  colors: SchoolColors;
  /** File name in the assets folder, or null. */
  logo: string | null;
  /** "Laredo, TX" — shown on cards that have room for it. */
  town: string;
}

export interface Team {
  id: string;
  schoolId: string;
  /** Game id, as the scene sets use them ("valorant", "overwatch"…). */
  game: string;
  /** "Dustdevils Red" when a school has more than one team in a game. */
  name: string;
  /** Player ids, in the order they are shown. */
  roster: string[];
}

export interface Player {
  id: string;
  schoolId: string;
  /** The name on screen. */
  handle: string;
  fullName: string;
  /** "Duelist", "Support", "Captain"… */
  role: string;
  /** File name in the assets folder, or null. */
  photo: string | null;
  /** How to say the handle out loud, for the casters. */
  saying: string;
  note: string;
}

export interface PeopleState {
  schools: School[];
  teams: Team[];
  players: Player[];
}

export const DEFAULT_COLORS: SchoolColors = {
  primary: '#C8102E',
  secondary: '#0B2A5B',
  accent: '#FFFFFF',
};

export const MAX_SCHOOLS = 400;
export const MAX_PLAYERS_PER_SCHOOL = 200;

/** The players of a team, in roster order, skipping any that are gone. */
export function rosterOf(state: PeopleState, teamId: string): Player[] {
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return [];
  return team.roster.map((id) => state.players.find((p) => p.id === id)).filter((p): p is Player => !!p);
}

/** Everything a graphic needs about one school, ready to drop into a design. */
export function schoolOf(state: PeopleState, schoolId: string | null): School | null {
  return state.schools.find((s) => s.id === schoolId) ?? null;
}

export const emptyPeople = (): PeopleState => ({ schools: [], teams: [], players: [] });
