/**
 * How strongly each part of a label is drawn until a person sets it (`#lib/canvas/label-look.svelte.ts`): the alpha of
 * its fill, of its outline and of a brush mask where it covers. An outline and a mask of what a person works on (the
 * shape selected, the one under the pointer) are never drawn fainter than this, whatever the person set. Kept apart from
 * the renderer, so what keeps their choice reads these numbers without it.
 */
export const DEFAULT_ALPHA = { fill: 0.08, outline: 0.8, masks: 0.45 } as const;
