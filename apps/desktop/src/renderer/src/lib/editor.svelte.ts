/** Which transition the editor is open on (null id = a new one). */
export const editor = $state<{ open: boolean; id: string | null }>({ open: false, id: null });

/**
 * What is selected in the editor, shared by the timeline and the properties panel so both always
 * agree on it (layer index, keyframe index inside that layer, and the moment being previewed).
 */
export const sel = $state<{ layer: number; frame: number | null; t: number }>({
  layer: 0,
  frame: null,
  t: 0,
});

export function openEditor(id: string | null): void {
  editor.id = id;
  sel.layer = 0;
  sel.frame = null;
  sel.t = 0;
  editor.open = true;
}

export function closeEditor(): void {
  editor.open = false;
}
