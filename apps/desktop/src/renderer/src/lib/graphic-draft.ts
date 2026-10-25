import type { GraphicDef, TransitionDef } from '@project-esports/shared';

/**
 * What the editor works on, for both kinds of design.
 *
 * Transitions and graphics are the same thing to the engine — layers with keyframes over a length —
 * so one editor builds both. A transition adds the cut and the covered part; a graphic adds how
 * long it stays on screen. Both are carried here and the parts the open design does not use are
 * left alone, which is why editing a graphic can never change a saved transition or the other way
 * round.
 */
export type EditorDraft = TransitionDef & { holdMs?: number };

/** A graphic, as the editor wants it. */
export function draftFromGraphic(def: GraphicDef): EditorDraft {
  return { ...def, cutMs: 0, coverFromMs: 0, coverToMs: 0 };
}

/** The editor's draft, back as a graphic (the cut and the covered part are not a graphic's business). */
export function graphicFromDraft(draft: EditorDraft): GraphicDef {
  const { id, name, builtIn, durationMs, layers, groups } = draft;
  return { id, name, builtIn, durationMs, holdMs: draft.holdMs ?? 0, layers, groups };
}
