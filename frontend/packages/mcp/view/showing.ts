/**
 * What the reader does for something that the chat's model wants shown on the open scan, and what it says of that. The
 * model sees neither the page nor what is on the screen: it is told what is there now, and what of its wish could not be.
 */
import { classKey, findsIn, kindName, type Find, type Page } from '@ra-atr/document';
import type { PageTarget } from '@ra-atr/page-viewer';
import { MARKS, type Marks } from '@ra-atr/page-viewer/light';
import { foundIn, marked, nameOf, queryOf } from '../src/reading.ts';
import type { Reading, ReadPage, Wanted } from '../src/wire.ts';

export interface Showing {
	/** Which of the scan's pages is open then. */
	page: number;
	/** What is searched for and marked from then on; unset: what was before. */
	query?: string;
	/** What is brought into view: a place, or the page whole; null: what is in view stays. */
	at: PageTarget | 'page' | null;
	marks?: readonly Marks[];
	colour?: { of: 'areas' | 'words'; colour: string };
	said: string;
}

/** What is open now. */
export interface Open {
	reading: Reading;
	pages: readonly Page[];
	/** Which of them. */
	page: number;
	/** What is drawn over it. */
	marks: readonly Marks[];
}

/** What of a page can be drawn, however far its words are laid on its ink by now. */
function drawable({ spot, blocks }: ReadPage): Set<Marks> {
	const lines = blocks.flatMap(({ lines }) => lines);
	const has = new Set<Marks>(['regions']);
	const hasLines = lines.some(({ box }) => box);
	if (hasLines) has.add('lines');
	if (hasLines || lines.some(({ words }) => words?.some(({ near }) => near))) has.add('words');
	if (spot) has.add('attention');
	return has;
}

const DRAWN = {
	regions: 'Its regions are drawn over it now.',
	lines: 'Its lines are drawn over it now.',
	words: 'Its words are drawn over it now.',
	attention: 'Where the model looked is drawn over it now.',
	nothing: 'Nothing is drawn over it now.',
} as const;
const NOT_DRAWN = {
	lines: 'The model that read this page does not say where its lines are: they cannot be drawn.',
	words: 'The model that read this page does not say where its words are: they cannot be drawn.',
	attention: 'The model server does not say where the model looked: it cannot be drawn.',
} as const;

/** The first place that was found, on the open page if there is one on it. */
function firstOf(finds: readonly Find[][], open: number): { page: number; find: Find } | null {
	const page = finds[open]!.length > 0 ? open : finds.findIndex(({ length }) => length > 0);
	return page < 0 ? null : { page, find: finds[page]![0]! };
}

export function placeOf({ group, line, words: [word] }: Find): PageTarget {
	return { group, line, word: word === undefined ? null : { line, word } };
}

/** Or in words why it cannot be shown. */
export function showing(wanted: Wanted, open: Open): Showing | string {
	const { reading, pages } = open;
	const { side, find, line, region, draw } = wanted;
	const colour = wanted.colour?.toLowerCase();
	let { page } = open;
	if (side) {
		page = reading.pages.findIndex((read) => read.side === side);
		if (page < 0)
			return `This scan is not cut into a left and a right page: ${nameOf(reading, open.page)} is all there is of it.`;
	}

	const said: string[] = [];
	const next: Omit<Showing, 'page' | 'said'> = { at: null };

	if (find) {
		const query = (next.query = queryOf(find));
		const finds = pages.map((each) => findsIn(each, query));
		const first = line === undefined && region === undefined && firstOf(finds, page);
		// A side that was asked for stays open, whatever stands on the other.
		if (first && (!side || first.page === page)) {
			({ page } = first);
			next.at = placeOf(first.find);
			said.push(`The first place on ${nameOf(reading, page)} is in view.`);
		}
		if (query !== '') said.push(foundIn(reading, pages, find));
		else said.push('Nothing is marked any more.');
	}

	const { groups, lines } = pages[page]!;
	const where = nameOf(reading, page);
	if (line !== undefined) {
		const at = lines[line - 1];
		const group = at && groups.find(({ lineIds }) => lineIds.includes(at.id));
		if (!group) return `There is no line ${line} on ${where}: it has ${lines.length}.`;
		next.at = { group: group.id, line: at.id };
		said.push(`Line ${line} of ${where} is in view: ${marked(at).replaceAll('\t', ' | ')}`);
	} else if (region !== undefined) {
		const group = groups[region - 1];
		if (!group) return `There is no region ${region} on ${where}: it has ${groups.length}.`;
		next.at = { group: group.id, line: null };
		const kind = kindName(classKey(group.blockClass), 'en');
		said.push(`Region ${region} (${kind}) of ${where} is in view.`);
	}

	if (draw) {
		const can = draw === 'nothing' || drawable(reading.pages[page]!).has(draw);
		if (can)
			next.marks =
				draw === 'nothing' ? [] : MARKS.filter((each) => each === 'regions' || each === draw);
		said.push(can ? DRAWN[draw] : NOT_DRAWN[draw as keyof typeof NOT_DRAWN]);
	}
	if (colour) {
		const drawn = next.marks ?? open.marks;
		// What is marked is meant, if anything is.
		const isMarked = !!find || line !== undefined || region !== undefined;
		const areas = !isMarked && !drawn.includes('words') && !drawn.includes('attention');
		next.colour = { of: areas ? 'areas' : 'words', colour };
		said.push(
			`The colour of ${areas ? 'its regions and lines' : 'words and what is marked'} is ${colour} now.`,
		);
	}

	const isElsewhere = page !== open.page;
	if (next.at === null && (isElsewhere || (!find && !draw && !colour))) {
		next.at = 'page';
		said.unshift(`The whole of ${where} is in view.`);
	}
	return { ...next, page, said: said.join('\n') };
}
