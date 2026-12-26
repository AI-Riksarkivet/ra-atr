import { describe, expect, it } from 'vitest';
import { HUES } from '#lib/viewer/block-colours.ts';
import { AS_DESIGNED, type MarkLook } from '#lib/viewer/marks.ts';
import { marksFrom, painted } from './look.ts';

describe('a kind of block', () => {
	const kindsOf = (look: MarkLook) => look.areas.kinds;

	it('gets a colour of its own, and the others keep theirs', () => {
		const table = painted(AS_DESIGNED, 'table', '#123456');
		expect(table).toEqual({
			...AS_DESIGNED,
			areas: { ...AS_DESIGNED.areas, kinds: { table: '#123456' } },
		});
		expect(kindsOf(painted(table, 'text', '#abcdef'))).toEqual({
			table: '#123456',
			text: '#abcdef',
		});
		expect(kindsOf(AS_DESIGNED)).toEqual({});
	});

	it('has none any more when it is given back the one that it has among the others', () => {
		const table = painted(AS_DESIGNED, 'table', '#123456');
		expect(kindsOf(painted(table, 'table', HUES.violet))).toEqual({});
		expect(kindsOf(painted(table, 'table', null))).toEqual({});
		// Where all are drawn in one colour, that is the one.
		const all = { ...table, areas: { ...table.areas, colour: '#777777' } };
		expect(kindsOf(painted(all, 'table', '#777777'))).toEqual({});
		expect(kindsOf(painted(all, 'table', HUES.violet))).toEqual({ table: HUES.violet });
	});
});

describe('what was kept', () => {
	it('is taken back', () => {
		const look: MarkLook = {
			areas: {
				colour: '#12ab9F',
				kinds: { table: '#445566' },
				hidden: ['picture', ''],
				outline: 0,
				fill: 1,
			},
			words: { colour: HUES.magenta, outline: 0.25, fill: 0, glow: 0.5 },
		};
		const kept = { marks: 'attention', own: ['#12ab9f'] } as const;
		expect(marksFrom(JSON.parse(JSON.stringify({ ...kept, ...look })))).toEqual({ ...kept, look });
	});

	it('gives way to the design where it is missing or not right', () => {
		const kept = {
			areas: {
				colour: null,
				kinds: { table: 'red', text: '#00ff00' },
				hidden: ['picture', 3],
				outline: 2,
				fill: 0.5,
				more: 1,
			},
			words: { glow: '1' },
			marks: 'all',
			own: ['red', '#00ff00', 7],
		};
		expect(marksFrom(kept)).toEqual({
			marks: 'lines',
			look: {
				areas: { ...AS_DESIGNED.areas, kinds: { text: '#00ff00' }, hidden: ['picture'], fill: 0.5 },
				words: AS_DESIGNED.words,
			},
			own: ['#00ff00'],
		});
	});

	it.each([
		null,
		undefined,
		'no object',
		7,
		[],
		{ areas: 'red', words: 7, own: '#00ff00' },
		{ areas: { hidden: 'table', kinds: '#00ff00' } },
	])('takes nothing from %j', (kept) => {
		expect(marksFrom(kept)).toEqual({ marks: 'lines', look: AS_DESIGNED, own: [] });
	});
});
