/**
 * The right-click menu. One menu for the whole window: a panel says what to put in it and where,
 * and the menu takes care of showing it, closing it and running what was picked.
 */
export interface MenuItem {
  name?: string;
  icon?: string;
  run?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
}

export const menu = $state<{ open: boolean; x: number; y: number; items: MenuItem[] }>({
  open: false,
  x: 0,
  y: 0,
  items: [],
});

/** Open the menu where the pointer is. Pass the event so the page's own menu never shows. */
export function openMenu(e: MouseEvent, items: MenuItem[]): void {
  e.preventDefault();
  e.stopPropagation();
  if (!items.length) return;
  menu.x = e.clientX;
  menu.y = e.clientY;
  menu.items = items;
  menu.open = true;
}

export const closeMenu = (): void => {
  menu.open = false;
  menu.items = [];
};
