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

/**
 * Animate mode. While it is on, moving or resizing a layer on the stage writes a keyframe at the
 * playhead instead of moving the layer itself, so nothing is recorded by accident.
 */
export const animate = $state<{ on: boolean }>({ on: false });

export function openEditor(id: string | null): void {
  editor.id = id;
  sel.layer = 0;
  sel.frame = null;
  sel.t = 0;
  animate.on = false;
  editor.open = true;
}

export function closeEditor(): void {
  editor.open = false;
}
