import type { TransitionDef, TransitionFrame } from '@project-esports/shared';

/**
 * Which design the editor is open on (null id = a new one). `kind` says whether it is a transition
 * or a graphic: the same editor builds both, with the few parts that differ switched over.
 */
export const editor = $state<{ open: boolean; id: string | null; kind: 'transition' | 'graphic' }>({
  open: false,
  id: null,
  kind: 'transition',
});

/**
 * What is selected in the editor, shared by the stage, the timeline and the properties panel so all
 * three always agree.
 *
 * `group` is set when a whole group is the target: then keyframes are written on the group, which is
 * how a movement is layered on top of what its layers already do.
 */
export const sel = $state<{
  layer: number;
  layers: number[];
  group: string | null;
  frame: number | null;
  t: number;
}>({ layer: 0, layers: [0], group: null, frame: null, t: 0 });

/**
 * Animate mode. While it is on, moving or resizing on the stage writes a keyframe at the playhead
 * instead of changing the layer itself, so nothing is recorded by accident.
 */
export const animate = $state<{ on: boolean }>({ on: false });

export function openEditor(id: string | null, kind: 'transition' | 'graphic' = 'transition'): void {
  editor.id = id;
  editor.kind = kind;
  selectNone();
  sel.t = 0;
  animate.on = false;
  editor.open = true;
}

export function closeEditor(): void {
  editor.open = false;
}

export function selectNone(): void {
  sel.layer = -1;
  sel.layers = [];
  sel.group = null;
  sel.frame = null;
}

/**
 * Select a layer. A layer that belongs to a group selects the whole group, unless `inside` is set
 * (double-click on the stage, or clicking the layer's own row in the timeline).
 */
export function selectLayer(
  def: TransitionDef,
  index: number,
  opts: { add?: boolean; inside?: boolean } = {},
): void {
  const layer = def.layers[index];
  if (!layer) return selectNone();
  const group = opts.inside ? null : (layer.group ?? null);
  if (group) return selectGroup(def, group);
  sel.group = null;
  sel.frame = null;
  sel.layer = index;
  sel.layers = opts.add && !sel.layers.includes(index) ? [...sel.layers, index] : [index];
}

export function selectGroup(def: TransitionDef, id: string): void {
  const members = def.layers.map((l, i) => (l.group === id ? i : -1)).filter((i) => i >= 0);
  sel.group = id;
  sel.layers = members;
  sel.layer = members[0] ?? -1;
  sel.frame = null;
}

/** The keyframes the editor is working on: the group's when one is selected, else the layer's. */
export function targetFrames(def: TransitionDef): TransitionFrame[] | null {
  if (sel.group) return def.groups?.find((g) => g.id === sel.group)?.frames ?? null;
  return def.layers[sel.layer]?.frames ?? null;
}

/** Keep the selection pointing at something that still exists. */
export function fixSelection(def: TransitionDef): void {
  if (sel.group && !def.groups?.some((g) => g.id === sel.group)) sel.group = null;
  sel.layers = sel.layers.filter((i) => i >= 0 && i < def.layers.length);
  if (!sel.layers.length) {
    sel.layer = def.layers.length ? Math.min(sel.layer, def.layers.length - 1) : -1;
    sel.layers = sel.layer >= 0 ? [sel.layer] : [];
  } else if (!sel.layers.includes(sel.layer)) {
    sel.layer = sel.layers[0]!;
  }
  const frames = targetFrames(def);
  if (sel.frame !== null && (!frames || sel.frame >= frames.length)) sel.frame = null;
}
