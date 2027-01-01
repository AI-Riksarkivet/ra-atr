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
			words: { colour: HUES.magenta, outline: 0.25, fill: 0 },
			attention: { colour: '#123456', glow: 0.5 },
			found: { colour: '#654321', outline: 0.5, fill: 0.1 },
		};
		const kept = { marks: ['words', 'attention'], own: ['#12ab9f'] };
		expect(marksFrom(JSON.parse(JSON.stringify({ ...kept, ...look })))).toEqual({ ...kept, look });
		expect(marksFrom({ marks: [] }).marks).toEqual([]);
	});

	it('is one kind of marks over the regions, from when no more could be drawn at once', () => {
		expect(marksFrom({ marks: 'attention' }).marks).toEqual(['regions', 'attention']);
		expect(marksFrom({ marks: 'regions' }).marks).toEqual(['regions']);
	});

	it('is for where the model looked what the words had, from when both had one colour', () => {
		const { attention, words } = marksFrom({ words: { colour: '#abcdef', glow: 0.5 } }).look;
		expect(attention).toEqual({ colour: '#abcdef', glow: 0.5 });
		expect(words).toEqual({ ...AS_DESIGNED.words, colour: '#abcdef' });
	});

	it('is for the words the design, where they were in the colour that both were designed in', () => {
		const words = { colour: AS_DESIGNED.attention.colour, outline: 0.9, fill: 0.3 };
		expect(marksFrom({ words, areas: { fill: 0.5 } }).look).toEqual({
			...AS_DESIGNED,
			areas: { ...AS_DESIGNED.areas, fill: 0.5 },
		});
		expect(marksFrom({ words, attention: AS_DESIGNED.attention }).look.words).toEqual(words);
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
			words: { fill: '1' },
			attention: { colour: 'red', glow: 2 },
			marks: ['words', 'all', 7, 'words'],
			own: ['red', '#00ff00', 7],
		};
		expect(marksFrom(kept)).toEqual({
			marks: ['words'],
			look: {
				areas: { ...AS_DESIGNED.areas, kinds: { text: '#00ff00' }, hidden: ['picture'], fill: 0.5 },
				words: AS_DESIGNED.words,
				attention: AS_DESIGNED.attention,
				found: AS_DESIGNED.found,
			},
			own: ['#00ff00'],
		});
	});

	it.each([
		null,
		undefined,
		'no object',
		7,
		// In a row of its own: a bare list is taken for the test's arguments.
		[[]],
		{ areas: 'red', words: 7, own: '#00ff00' },
		{ areas: { hidden: 'table', kinds: '#00ff00' } },
	])('takes nothing from %j', (kept) => {
		expect(marksFrom(kept)).toEqual({ marks: ['regions', 'lines'], look: AS_DESIGNED, own: [] });
	});

	it('takes the glow that was the design once for the design of today, and leaves one that a person chose', () => {
		const glowOf = (glow: number) =>
			marksFrom({ attention: { colour: AS_DESIGNED.attention.colour, glow } }).look.attention.glow;
		expect(glowOf(0.9)).toBe(AS_DESIGNED.attention.glow);
		expect(glowOf(0.8)).toBe(0.8);
	});
});
