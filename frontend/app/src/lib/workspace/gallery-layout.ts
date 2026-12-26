/** How the gallery lays out its scans: in as many columns as the person says, or as fit, and how large each is then. */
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
/** The scan's name, and the lines that were found. */
const NAME = 1.5;
const FINDS = 3.75;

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
	/** How high a tile is, and what is in it: the picture, the caption, the scan's name and what was found. */
	height: number;
	rows: [picture: number, caption: number, name: number, finds: number];
}

/** The numbers of columns that fit into the view. */
export const choicesFor = ({ width, rem }: View): number[] =>
	CHOICES.filter((n) => n === 1 || tileIn(width, n, rem) >= NARROWEST * rem);

/** The choice next to `now` columns whose pictures are larger, or smaller; `now` where there is none. */
export const nextTo = (now: number, larger: boolean, choices: readonly number[]): number =>
	(larger ? choices.findLast((n) => n < now) : choices.find((n) => n > now)) ?? now;

/** How wide each of `n` tiles beside each other is. */
const tileIn = (width: number, n: number, rem: number): number => (width - (n + 1) * GAP * rem) / n;

/** As many as fit with pictures of the usual height. */
function fitting({ width, rem }: View, shape: number): number {
	const tile = Math.min(Math.max(USUAL.high * shape, USUAL.narrowest), USUAL.widest);
	return Math.max(1, Math.floor((width / rem - GAP) / (tile + GAP)));
}

export function layoutOf(
	view: View,
	{
		columns,
		shape,
		named,
		finds,
	}: {
		/** What was chosen, perhaps in a wider window; null: as many as fit. */
		columns: number | null;
		/** How wide the volume's scans are for their height. */
		shape: number;
		/** They have names. */
		named: boolean;
		/** Something was found in their text. */
		finds: boolean;
	},
): Layout {
	const { width, height, rem } = view;
	const n = columns === null ? fitting(view, shape) : Math.min(columns, choicesFor(view).at(-1)!);
	const beneath = [CAPTION, named ? NAME : 0, finds ? FINDS : 0].map((high) => high * rem);
	const around = 2 * GAP * rem + 2 * BORDER;
	const highest = Math.floor(
		Math.max(LOWEST_VIEW * rem, height) - beneath.reduce((a, b) => a + b, around),
	);

	const inside = Math.max(0, tileIn(width, n, rem) - 2 * BORDER);
	const picture =
		inside / shape > highest
			? { width: highest * shape, height: highest }
			: { width: inside, height: Math.round(inside / shape) };
	const [caption, name, lines] = beneath;
	// The first two have the borders in them.
	const rows: Layout['rows'] = [picture.height + BORDER, caption + BORDER, name, lines];
	return {
		columns: n,
		width: n * (picture.width + 2 * BORDER) + (n + 1) * GAP * rem,
		picture,
		height: rows.reduce((a, b) => a + b),
		rows,
	};
}
