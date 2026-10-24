/** The match score shown on air: two teams, a best-of and a label ("Quarterfinal"). */

export type ScoreSide = 'a' | 'b';

export interface ScoreTeam {
  name: string;
  /** Short name for tight overlays ("TAMIU"). */
  short: string;
  color: string;
  score: number;
}

export interface ScoreState {
  teamA: ScoreTeam;
  teamB: ScoreTeam;
  /** 1, 3, 5, 7… */
  bestOf: number;
  label: string;
}

export const MAX_SCORE = 99;
export const BEST_OF_OPTIONS = [1, 3, 5, 7] as const;

/** Wins needed to take a best-of series (BO3 → 2). */
export const winsNeeded = (bestOf: number): number => Math.floor(bestOf / 2) + 1;

export const DEFAULT_SCORE: ScoreState = {
  teamA: { name: 'Team A', short: 'A', color: '#C8102E', score: 0 },
  teamB: { name: 'Team B', short: 'B', color: '#0B2A5B', score: 0 },
  bestOf: 3,
  label: '',
};
