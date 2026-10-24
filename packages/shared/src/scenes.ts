/** Scene organization: sets per game, scenes that are always available, and color pins. */

export type PinColor = 'red' | 'gold' | 'blue' | 'green';
export const PIN_COLORS: Record<PinColor, string> = {
  red: '#FF4D5E',
  gold: '#F5C542',
  blue: '#4D9BFF',
  green: '#3FB27F',
};

export interface SceneSet {
  id: string;
  name: string;
  /** Short label for tabs, e.g. "VAL". */
  short: string;
  color: string;
  /** OBS scene names, in display order. A scene can be in several sets (it is the same OBS scene). */
  scenes: string[];
}

/** Sets created on first run (empty: the user adds scenes). */
export const DEFAULT_SCENE_SETS: SceneSet[] = [
  { id: 'valorant', name: 'Valorant', short: 'VAL', color: '#FF4655', scenes: [] },
  { id: 'overwatch', name: 'Overwatch 2', short: 'OW', color: '#F99E1A', scenes: [] },
  { id: 'rocket-league', name: 'Rocket League', short: 'RL', color: '#1F8FFF', scenes: [] },
  { id: 'smash', name: 'Smash Ultimate', short: 'SSB', color: '#E83A3A', scenes: [] },
  { id: 'marvel-rivals', name: 'Marvel Rivals', short: 'MR', color: '#F5C518', scenes: [] },
];

/** Membership target for the "always here" row. */
export const ALWAYS_SET_ID = 'always';
