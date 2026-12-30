import { describe, expect, it } from 'vitest';
import type { Line, LineGroup } from '#lib/types.ts';
import { countOf, EVERYTHING, firstLines, isNarrow, partOf, type Sought } from './searched.ts';

const line = (id: number, more: Partial<Line> = {}): Line =>
	({
		id,
		text: `rad ${id}`,
		bbox: { x: 0, y: 0, w: 9, h: 9, confidence: 1 },
		confidence: 1,
		complete: true,
		...more,
	}) as Line;
const group = (id: string, blockClass: string, lineIds: number[]): LineGroup =>
	({ id, blockClass, lineIds }) as LineGroup;

const person = { kind: 'person', from: 1, to: 3 };
const place = { kind: 'place', from: 4, to: 5 };

const page = {
	lines: [
		line(1),
		line(2, { confidence: 0.2 }),
		line(3, { edited: true }),
		line(4, { text: 'smeden Tobias Johansson, i Norrköping', tags: [person, place] }),
	],
	groups: [group('a', 'Text', [1, 2]), group('b', 'Table', [3, 4])],
};
const left = (kinds: string[], states: Sought[], tags: string[] = []): unknown => {
	const { groups, lines } = partOf(page, { ...EVERYTHING, kinds, states, tags });
	return [groups.map(({ id, lineIds }) => [id, ...lineIds]), lines.map(({ id }) => id)];
};

describe('what a filter leaves of a page', () => {
	const [text, table] = [...countOf(page).kinds.keys()];

	it('is only the regions of the kinds that are asked for', () => {
		expect(left([table], [])).toEqual([[['b', 3, 4]], [3, 4]]);
		expect(left([text, table], [])).toEqual([
			[
				['a', 1, 2],
				['b', 3, 4],
			],
			[1, 2, 3, 4],
		]);
	});

	it('is only the lines that ask for a look, and no region without one', () => {
		expect(left([], ['unsure'])).toEqual([[['a', 2]], [2]]);
		expect(left([text], ['corrected'])).toEqual([[], []]);
	});

	it('is only the lines with a tag of one of the kinds, and in the state that is asked for', () => {
		expect(left([], [], ['person'])).toEqual([[['b', 4]], [4]]);
		expect(left([], [], ['date', 'place'])).toEqual([[['b', 4]], [4]]);
		expect(left([], ['corrected'], ['person'])).toEqual([[], []]);
	});

	it('is only what a person has seen to, corrected or not', () => {
		const right = {
			...page,
			lines: page.lines.map((l) => (l.id === 1 ? { ...l, checked: true as const } : l)),
		};
		const { lines } = partOf(right, { ...EVERYTHING, states: ['checked'] });
		expect(lines.map(({ id }) => id)).toEqual([1, 3]);
	});

	it('is only the lines that the model was as sure of as is asked', () => {
		const only = { ...EVERYTHING, certainty: { from: 50, to: null } };
		expect(isNarrow(only)).toBe(true);
		expect(partOf(page, only).lines.map(({ id }) => id)).toEqual([1, 3, 4]);
	});

	it('is shown by its first lines, with the tags marked that are asked for', () => {
		const only = { ...EVERYTHING, tags: ['person'] };
		expect(isNarrow(only)).toBe(true);
		const [first, ...more] = firstLines(partOf(page, only), only, 3);
		expect(more).toEqual([]);
		expect(first.ranges.map(([from, to]) => first.text.slice(from, to))).toEqual([
			'Tobias Johansson',
		]);
		expect(firstLines(page, { ...only, states: ['unsure'], tags: [] }, 1)[0]).toMatchObject({
			text: 'rad 2',
			ranges: [[0, 5]],
		});
		expect(firstLines(page, EVERYTHING, 2).map(({ id }) => id)).toEqual([1, 2]);
	});
});

it('counts what can be asked for', () => {
	const { kinds, states, tags } = countOf(page);
	expect([...kinds.values()]).toEqual([1, 1]);
	expect(states).toEqual({ unsure: 1, corrected: 1, checked: 1 });
	expect([...tags]).toEqual([
		['person', 1],
		['place', 1],
	]);
});
