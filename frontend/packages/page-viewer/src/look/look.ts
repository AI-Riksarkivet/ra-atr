/** How the marks over a page look, as a value: changed, and brought back from where it was kept. */
import { blockColour } from '#lib/viewer/block-colours.ts';
import { AS_DESIGNED, type MarkLook } from '#lib/viewer/marks.ts';
import { MARKS, type Marks } from './shown.ts';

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
	marks: Marks;
	/** In what colours, and how opaque. */
	look: MarkLook;
	/** The colours that the person keeps among the swatches, as `#rrggbb`. */
	own: string[];
}

/** From `{ marks, own, ...look }` as it was kept, with the design in the place of all that is missing or not known. */
export function marksFrom(kept: unknown): KeptMarks {
	const from: Record<string, unknown> = Object(kept);
	const areas: Record<string, unknown> = Object(from.areas);
	return {
		marks: MARKS.find((each) => each === from.marks) ?? 'lines',
		look: {
			areas: {
				...restored(AS_DESIGNED.areas, areas),
				kinds: colours(areas.kinds),
				hidden: strings(areas.hidden),
			},
			words: restored(AS_DESIGNED.words, from.words),
		},
		own: strings(from.own).filter(isColour),
	};
}
