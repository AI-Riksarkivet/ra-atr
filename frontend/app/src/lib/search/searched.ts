/** What a filter leaves of a page for the search through all volumes, and how much there is to ask for. */
import { classKey } from '@ra-atr/document';
import type { ImageDocument } from '#lib/types.ts';
import { isIn, isOfKind } from '#lib/workspace/text-filter.ts';

export type Part = Pick<ImageDocument, 'lines' | 'groups'>;

/** What of the pages is searched. */
export interface Only {
	/** Regions of these kinds (`classKey`); of every kind, where none is named. */
	readonly kinds: readonly string[];
	/** Lines in one of these states; in any, where none is named. */
	readonly states: readonly Sought[];
}

/** What a line can be asked for by: one that is not read says nothing that could be found. */
export type Sought = 'unsure' | 'corrected';

/** How much there is of each in what is searched, whatever is asked for. */
export interface Tally {
	readonly kinds: ReadonlyMap<string, number>;
	readonly states: Readonly<Record<Sought, number>>;
}

export const EVERYTHING: Only = { kinds: [], states: [] };

/** The regions and lines of a page that are asked for. */
export function partOf(page: Part, only: Only): Part {
	const groups = page.groups.filter((group) => isOfKind(group, only));
	const ofKind = new Set(groups.flatMap(({ lineIds }) => lineIds));
	const isAsked = (line: Part['lines'][number]): boolean =>
		ofKind.has(line.id) &&
		(only.states.length === 0 || only.states.some((state) => isIn(line, state)));
	const lines = page.lines.filter(isAsked);
	const left = new Set(lines.map(({ id }) => id));
	const inThem = groups.map((group) => ({
		...group,
		lineIds: group.lineIds.filter((id) => left.has(id)),
	}));
	return { groups: inThem.filter(({ lineIds }) => lineIds.length > 0), lines };
}

export function countOf({ groups, lines }: Part): Tally {
	const kinds = new Map<string, number>();
	for (const { blockClass, lineIds } of groups) {
		const kind = classKey(blockClass);
		if (lineIds.length > 0) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
	}
	const states = { unsure: 0, corrected: 0 };
	for (const line of lines)
		for (const state of ['unsure', 'corrected'] as const) if (isIn(line, state)) states[state]++;
	return { kinds, states };
}
