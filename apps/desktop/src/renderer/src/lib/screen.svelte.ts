/** Which screen the window is showing. The live studio is the one the show runs from. */
export type ScreenId = 'live' | 'graphics' | 'teams';

export const screen = $state<{ id: ScreenId }>({ id: 'live' });

export const goTo = (id: ScreenId): void => {
  screen.id = id;
};
