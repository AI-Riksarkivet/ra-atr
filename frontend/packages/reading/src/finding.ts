/** What the two networks say of a scan, and the pages that it is made into for it. */
import { AS_SCANNED, type Arrangement, type Turn } from '@ra-atr/document';

/** In the order of the network's answer. The first three are openings, which are cut at the fold. */
const KINDS = [
	/** Two pages. */
	'two',
	/** One title over both pages, with rows of its own on each. */
	'account',
	/** A table whose rows run over both pages. */
	'across',
	/** A sheet that lies over the fold. */
	'loose',
	/** A single page or sheet. */
	'one',
	/**
	 * A cover, a spine, a title card or a target card. Of 16,799 scans drawn from 1,400 volumes the network calls 408 so,
	 * and by eye one of them is a page with a text of its own.
	 */
	'card',
] as const;
const OPENINGS = 3;

export type ScanKind = (typeof KINDS)[number];

export interface Finding {
	kind: ScanKind;
	/** How likely it is that the scan shows an opening, 0 to 1. */
	opening: number;
	/** Where the fold of an opening is, as a share of the scan's width. */
	fold: number;
	/** How far each page has to be turned clockwise to stand upright: one, or the left and the right of an opening. */
	turns: readonly Turn[];
	/** Whether nothing is written on them, page for page. An earlier version of the app did not look for that. */
	empty?: readonly boolean[];
}

/** From here on a scan is cut: 95.5 % of 9,084 hard scans were cut or left whole rightly (the model's own page). */
const CUT_FROM = 0.5;
/**
 * A page is turned only when the network is this sure. So it puts 880 of 1,155 turned pages right, and turns 7 of all
 * 4,917 wrongly (the model's own page).
 */
const TURN_FROM = 0.9;
/** The columns beside the likeliest one that say with it where the fold is. */
const BESIDE = 2;
/**
 * A page is empty only when the network is this sure that nothing is written there: a page that is read for nothing takes
 * a moment, one that is left out may not be missed. So about one empty page in three is read all the same, and those with
 * a single faint word on them are nearly all that are taken for empty wrongly.
 */
const EMPTY_BELOW = -3.5;

const largest = (values: ArrayLike<number>): number => {
	let at = 0;
	for (let i = 1; i < values.length; i++) if (values[i]! > values[at]!) at = i;
	return at;
};

/** From how likely each kind of scan is, and how likely the fold is in each of the columns. */
export function openingIn(
	kinds: ArrayLike<number>,
	columns: ArrayLike<number>,
): Omit<Finding, 'turns'> {
	const all = Array.from(kinds);
	const opening = all.slice(0, OPENINGS).reduce((sum, p) => sum + p, 0);
	const [from, to] = opening >= CUT_FROM ? [0, OPENINGS] : [OPENINGS, all.length];
	const kind = KINDS[from + largest(all.slice(from, to))]!;

	const at = largest(columns);
	let [weight, sum] = [0, 0];
	for (let c = Math.max(0, at - BESIDE); c <= Math.min(columns.length - 1, at + BESIDE); c++) {
		weight += columns[c]!;
		sum += columns[c]! * c;
	}
	return { kind, opening, fold: (sum / weight + 0.5) / columns.length };
}

export const isOpening = ({ opening }: Pick<Finding, 'opening'>): boolean => opening >= CUT_FROM;

/** What is known of a scan that shows one written sheet, as its archive says, whatever it looks like. */
export function asOneSheet(finding: Finding): Finding {
	const { empty } = finding;
	return {
		...finding,
		kind: 'one',
		opening: 0,
		// Those of an opening are its halves'.
		turns: isOpening(finding) ? [0] : finding.turns,
		...(empty && { empty: [empty.every(Boolean)] }),
	};
}

/** From how likely the page is turned by 0, 90, 180 and 270 degrees counter-clockwise. */
export function turnIn(turns: ArrayLike<number>): Turn {
	const at = largest(turns);
	return turns[at]! >= TURN_FROM ? ((at * 90) as Turn) : 0;
}

/** From how surely something is written on the page: below 0 rather nothing. */
export const emptyIn = (written: ArrayLike<number>): boolean => written[0]! < EMPTY_BELOW;

/** What is done with scans without asking. */
export interface Automatic {
	/** An opening is cut into its two pages. */
	cut: boolean;
	/** A page that is turned is put upright. */
	turn: boolean;
	/** A cover, a card or an empty page is left out when its volume is read. */
	skip: boolean;
}

/** The pages that the scan is made into for it. */
export function arrangementFor(
	finding: Finding,
	{ cut, turn }: Pick<Automatic, 'cut' | 'turn'> = { cut: true, turn: true },
): Arrangement {
	const [left = 0, right = 0] = turn ? finding.turns : [];
	// The turns that were found are those of its pages, not of the whole.
	if (isOpening(finding) && !cut) return AS_SCANNED;
	if (!isOpening(finding)) return { as: 'whole', turn: left };
	const further = left || right ? { further: [left, right] as const } : {};
	return { as: 'pages', turn: 0, at: finding.fold, ...further };
}
