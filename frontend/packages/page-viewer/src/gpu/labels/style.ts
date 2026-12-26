/**
 * The row style table (`docs/design/renderer.md` §2.4): 8 bytes a row of a label table, which every shape renderer's
 * vertex shader reads by the row a record names.
 *
 * ```
 * word 0: rgba8   the row's colour (its layer's, else its class's, else its status's), its alpha its class's opacity
 *                 times its layer's
 * word 1: flags   the STYLE_* bits below; the rest of the word is zero
 * ```
 *
 * Hiding, deleting, a change of status, hovering and selecting write a row's 8 bytes and nothing else (`changedRuns`):
 * its geometry is not packed again.
 */

/** Not drawn: a hidden layer or track, a local delete, a shape pinned to another frame of a video. */
export const STYLE_HIDDEN = 1;
/** Selected: drawn in the highlight colour, opaque and wider. */
export const STYLE_SELECTED = 2;
/** Under the pointer: drawn in the highlight colour. */
export const STYLE_HOVERED = 4;
/** A model's proposal nobody kept or removed: drawn with a thinner, lighter outline. */
export const STYLE_PROPOSAL = 8;
/** Dimmed: drawn at a fraction of its alpha, the place a dragged shape is dragged from. */
export const STYLE_DIMMED = 16;
/** The row's geometry is drawn by the delta batch: its base copy is not drawn (`scene.ts`). */
export const STYLE_SUPERSEDED = 32;
/** A video track's keyframe: drawn by its track's stretches at the playhead alone, never as the box it holds
 *  (`scene.ts` `packSegments`). */
export const STYLE_TRACKED = 64;

/** Words a row takes in the table. */
export const STYLE_WORDS = 2;

/** Word 0 of a row: `rgb` (`0xRRGGBB`) and `alpha` as the bytes `unpack4x8unorm` reads as r, g, b, a. */
export function colourWord(rgb: number, alpha = 255): number {
	const r = (rgb >> 16) & 0xff;
	const g = (rgb >> 8) & 0xff;
	const b = rgb & 0xff;
	return (r | (g << 8) | (b << 16) | ((alpha & 0xff) << 24)) >>> 0;
}

/**
 * The stretches of rows whose words differ between `held` (what the GPU's table holds, null for nothing) and `next`,
 * for the first `rows` rows (a row past those `held` holds differs), as `[first, end)` pairs of rows: each one upload. A
 * row the GPU holds as it is uploads nothing, so one row's change is its own 8 bytes. `among`, when given, names every
 * row written since the GPU's table was uploaded: only those, and the rows past `held`, are compared, so an edit's
 * upload reads its own rows and not the table. Past `MAX_RUNS` stretches, the one stretch from the first change to the
 * last is answered: a write a stretch costs more than the bytes between them.
 */
export function changedRuns(
	held: Uint32Array | null,
	next: Uint32Array,
	rows: number,
	among: Iterable<number> | null = null,
): number[] {
	if (held === null) return rows > 0 ? [0, rows] : [];
	// A row past those the GPU holds (a shape appended) is uploaded whatever its words.
	const holds = Math.min(rows, Math.floor(held.length / STYLE_WORDS));
	const runs: number[] = [];
	let start = -1;
	let end = -1;
	const visit = (row: number): void => {
		const at = row * STYLE_WORDS;
		if (row < holds && held[at] === next[at] && held[at + 1] === next[at + 1]) return;
		if (row === end) {
			end += 1;
			return;
		}
		if (start >= 0) runs.push(start, end);
		start = row;
		end = row + 1;
	};
	if (among === null) for (let row = 0; row < holds; row += 1) visit(row);
	else {
		const written = Uint32Array.from(among).sort();
		for (let k = 0; k < written.length; k += 1) {
			const row = written[k]!;
			if (row < holds && (k === 0 || row !== written[k - 1])) visit(row);
		}
	}
	for (let row = holds; row < rows; row += 1) visit(row);
	if (start >= 0) runs.push(start, end);
	if (runs.length / 2 > MAX_RUNS) return [runs[0]!, runs[runs.length - 1]!];
	return runs;
}

/** The most stretches of a style table uploaded one write each. */
export const MAX_RUNS = 32;
