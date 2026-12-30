/** How the gallery lays out its scans: in as many columns as the person says, or as suit it, and how large each is. */
import type { Size } from '@ra-atr/document';

/** What they can say, as far as it fits. */
const CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 12] as const;

/** All in rem. */
const GAP = 0.75;
/** A tile has at least so much: beneath its picture stand its number and what has become of its pages. */
const NARROWEST = 6.5;
/** With as many as fit, the pictures are about so high, and the tiles at least and at most so wide. */
const USUAL = { high: 12.5, narrowest: 9.5, widest: 16 } as const;
/** A picture is no higher than the view, which may be lower than that. */
const LOWEST_VIEW = 8;
const CAPTION = 2.25;
/** The scan's name, the lines that were found, and what the page names. */
const NAME = 1.5;
const FINDS = 3.75;
const TAGS = 1.5;

/** On each side of a tile, in pixels. */
const BORDER = 1;

export interface View extends Size {
	/** How many pixels a rem is. */
	rem: number;
}

export interface Layout {
	columns: number;
	/** So wide are they together, with what is round them. This and the others are in pixels. */
	width: number;
	/** The room that each scan's picture has. */
	picture: Size;
	/** How high a tile is, and what is in it: the picture, the caption, the scan's name, what it names and what was found. */
	height: number;
	rows: [picture: number, caption: number, name: number, tags: number, finds: number];
}

/** The numbers of columns that fit into the view. */
export const choicesFor = ({ width, rem }: View): number[] =>
	CHOICES.filter((n) => n === 1 || tileIn(width, n, rem) >= NARROWEST * rem);

/** The choice next to `now` columns whose pictures are larger, or smaller; `now` where there is none. */
export const nextTo = (now: number, larger: boolean, choices: readonly number[]): number =>
	(larger ? choices.findLast((n) => n < now) : choices.find((n) => n > now)) ?? now;

/** How wide each of `n` tiles beside each other is. */
const tileIn = (width: number, n: number, rem: number): number => (width - (n + 1) * GAP * rem) / n;

interface Asked {
	/** What was chosen, perhaps in a wider window; null: the app chooses. */
	columns: number | null;
	/** How wide the volume's scans are for their height. */
	shape: number;
	/** How many it has. */
	scans: number;
	/** They have names. */
	named: boolean;
	/** Some of them name somebody or something. */
	tagged: boolean;
	/** Something was found in their text. */
	finds: boolean;
}

/** So high a picture may be for `rows` rows to be in view at once, with `beneath` under each. */
const highestIn = ({ height, rem }: View, rows: number, beneath: number): number =>
	Math.floor(
		(Math.max(LOWEST_VIEW * rem, height) - (rows + 1) * GAP * rem) / rows - beneath - 2 * BORDER,
	);

/** What a picture has in one of `columns` columns, where it may be `highest` high. */
function pictureIn({ width, rem }: View, columns: number, shape: number, highest: number): Size {
	const inside = Math.max(0, tileIn(width, columns, rem) - 2 * BORDER);
	return inside / shape > highest
		? { width: highest * shape, height: highest }
		: { width: inside, height: Math.round(inside / shape) };
}

/**
 * A few scans stand in the columns in which their pictures are largest with all of them in view. Where they would be
 * smaller than usual, there are as many columns as fit with pictures of the usual height, and the person scrolls.
 */
function byThemselves(view: View, { shape, scans }: Asked, beneath: number) {
	const { width, rem } = view;
	const tile = Math.min(Math.max(USUAL.high * shape, USUAL.narrowest), USUAL.widest);
	const most = Math.max(1, Math.floor((width / rem - GAP) / (tile + GAP)));
	let best = { columns: most, highest: Infinity };
	let largest = (tile * rem) / shape;
	for (let columns = 1; columns <= most; columns++) {
		const highest = highestIn(view, Math.ceil(scans / columns), beneath);
		const { height } = pictureIn(view, columns, shape, highest);
		if (height <= largest) continue;
		best = { columns, highest };
		largest = height;
	}
	return best;
}

export function layoutOf(view: View, asked: Asked): Layout {
	const { columns, shape, named, tagged, finds } = asked;
	const [caption, name, tags, lines] = [
		CAPTION,
		named ? NAME : 0,
		tagged ? TAGS : 0,
		finds ? FINDS : 0,
	].map((high) => high * view.rem);
	// What the pages name and what a search has found makes the tiles higher, and changes nothing else.
	const { columns: n, highest } =
		columns === null
			? byThemselves(view, asked, caption + name)
			: { columns: Math.min(columns, choicesFor(view).at(-1)!), highest: Infinity };
	const one = highestIn(view, 1, caption + name + tags + lines);
	const picture = pictureIn(view, n, shape, Math.min(highest, one));
	// The first two have the borders in them.
	const rows: Layout['rows'] = [picture.height + BORDER, caption + BORDER, name, tags, lines];
	return {
		columns: n,
		width: n * (picture.width + 2 * BORDER) + (n + 1) * GAP * view.rem,
		picture,
		height: rows.reduce((a, b) => a + b),
		rows,
	};
}
