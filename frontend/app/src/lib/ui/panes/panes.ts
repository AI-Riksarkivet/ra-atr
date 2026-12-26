/**
 * The sizes of the two panes at the sides of a main one, in CSS pixels and not in shares: the main one has what they
 * leave, so that a larger window gives its room to that one alone. A size is a width, or a height where they are
 * stacked.
 */

/** The gap beside a pane, which is also what it is pulled by. */
export const DIVIDER = 6;
/** Pulled below this share of its least size, a pane shuts. */
const SHUTS_BELOW = 0.5;

export interface Pane {
	/** What a person gave it. It has less where the window has no room for it. */
	size: number;
	least: number;
	shut: boolean;
}

/** The panes before and after the main one. */
export type Sides = readonly [Pane | null, Pane | null];

/**
 * The sizes that the two have in this room, of which the main one wants `main` at the least. Where there is too little,
 * the one after it gives way first, down to its least size, then the one before it, and the main one last.
 */
export function fitted(room: number, main: number, sides: Sides): [number, number] {
	const [before, after] = sides.map((pane) =>
		pane && !pane.shut ? Math.max(pane.size, pane.least) : 0,
	);
	const gaps = DIVIDER * sides.filter(Boolean).length;
	const sizes: [number, number] = [before, after];
	let missing = before + after + gaps + main - room;
	for (const side of [1, 0] as const) {
		const spare = sizes[side] - (sides[side]?.least ?? 0);
		const given = Math.max(0, Math.min(missing, spare));
		sizes[side] -= given;
		missing -= given;
	}
	return sizes;
}

/** The pane when it is pulled to this size, and may have `most`. Shut, it keeps the size that it opens to again. */
export function pulledTo(pane: Pane, size: number, most: number): Pane {
	if (size < pane.least * SHUTS_BELOW) return { ...pane, shut: true };
	return {
		...pane,
		size: Math.round(Math.max(pane.least, Math.min(size, most))),
		shut: false,
	};
}
