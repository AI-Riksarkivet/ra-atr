import { describe, expect, it } from 'vitest';
import type { Line, LineGroup } from '#lib/types.ts';
import { countOf, partOf } from './searched.ts';

const line = (id: number, more: Partial<Line> = {}): Line =>
	({ id, text: `rad ${id}`, confidence: 1, complete: true, ...more }) as Line;
const group = (id: string, blockClass: string, lineIds: number[]): LineGroup =>
	({ id, blockClass, lineIds }) as LineGroup;

const page = {
	lines: [line(1), line(2, { confidence: 0.2 }), line(3, { edited: true }), line(4)],
	groups: [group('a', 'Text', [1, 2]), group('b', 'Table', [3, 4])],
};
const left = (kinds: string[], states: ('unsure' | 'corrected')[]): unknown => {
	const { groups, lines } = partOf(page, { kinds, states });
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
});

it('counts what can be asked for', () => {
	const { kinds, states } = countOf(page);
	expect([...kinds.values()]).toEqual([1, 1]);
	expect(states).toEqual({ unsure: 1, corrected: 1 });
});
