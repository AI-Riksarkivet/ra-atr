/** How the marks over a page look, as a value: changed, and brought back from where it was kept. */
import { blockColour } from '#lib/viewer/block-colours.ts';
import { AS_DESIGNED, type MarkLook } from '#lib/viewer/marks.ts';
import { AT_FIRST, MARKS, type Marks } from './shown.ts';

/** With a kind of block in a colour of its own; null: in that which it has among the others. */
export function painted(look: MarkLook, kind: string, colour: string | null): MarkLook {
	const { areas } = look;
	const { [kind]: _, ...kinds } = areas.kinds;
	const own = colour !== null && colour !== blockColour(kind, { ...areas, kinds });
	return { ...look, areas: { ...areas, kinds: own ? { ...kinds, [kind]: colour } : kinds } };
}

const isColour = (value: unknown): value is string =>
	typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

/** Whether `value` can stand for `designed`: a colour as `#rrggbb`, or a share from 0 to 1. */
const fits = (value: unknown, designed: unknown): boolean =>
	typeof designed === 'number'
		? typeof value === 'number' && value >= 0 && value <= 1
		: isColour(value);

const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((each) => typeof each === 'string') : [];

const colours = (value: unknown): Record<string, string> =>
	Object.fromEntries(
		Object.entries(Object(value)).filter((each): each is [string, string] => isColour(each[1])),
	);

/** `designed`, with what of it was kept. */
const restored = <T extends object>(designed: T, kept: unknown): T => {
	const from: Record<string, unknown> = Object(kept);
	const own = Object.entries(designed).filter(([key, value]) => fits(from[key], value));
	return { ...designed, ...Object.fromEntries(own.map(([key]) => [key, from[key]])) };
};

/** What a browser keeps of the marks between visits. */
export interface KeptMarks {
	/** What is drawn over the page. */
	marks: readonly Marks[];
	/** In what colours, and how opaque. */
	look: MarkLook;
	/** The colours that the person keeps among the swatches, as `#rrggbb`. */
	own: string[];
}

/** When no more than one kind could be drawn over the regions, it was kept by its name alone. */
const marksIn = (kept: unknown): readonly Marks[] => {
	const named: unknown = typeof kept === 'string' ? ['regions', kept] : kept;
	return Array.isArray(named) ? MARKS.filter((each) => named.includes(each)) : AT_FIRST;
};

/** The words' look as it was kept. In one look with where the model looked, both were designed in the colour of that. */
const wordsIn = ({ words, attention }: Record<string, unknown>): unknown =>
	attention === undefined && Object(words).colour === AS_DESIGNED.attention.colour ? null : words;

/** The glow was stronger by design once, and was kept with the rest by whoever changed anything else. */
const ONCE = 0.9;
const glowIn = (kept: unknown): unknown =>
	Object(kept).glow === ONCE ? { ...Object(kept), glow: undefined } : kept;

/** From `{ marks, own, ...look }` as it was kept, with the design in the place of all that is missing or not known. */
export function marksFrom(kept: unknown): KeptMarks {
	const from: Record<string, unknown> = Object(kept);
	const areas: Record<string, unknown> = Object(from.areas);
	return {
		marks: marksIn(from.marks),
		look: {
			areas: {
				...restored(AS_DESIGNED.areas, areas),
				kinds: colours(areas.kinds),
				hidden: strings(areas.hidden),
			},
			words: restored(AS_DESIGNED.words, wordsIn(from)),
			// Before it had a look of its own it was kept with the words, in their colour.
			attention: restored(AS_DESIGNED.attention, glowIn(from.attention ?? from.words)),
			found: restored(AS_DESIGNED.found, from.found),
		},
		own: strings(from.own).filter(isColour),
	};
}
