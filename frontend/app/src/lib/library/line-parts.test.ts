import { describe, expect, it } from 'vitest';
import { isSeen } from '@ra-atr/document';
import type { Line } from '#lib/types.ts';
import { divided, joined } from './line-parts.ts';

const [WIDE, HIGH] = [90, 40];
/** A line whose words stand beside each other, 100 pixels from one to the next. */
const lineOf = (text: string, sure: readonly number[] = [], more: Partial<Line> = {}): Line => ({
	id: 4,
	bbox: { x: 0, y: 100, w: 1000, h: HIGH, confidence: 0.9 },
	text,
	confidence: sure.length === 0 ? 0.6 : sure.reduce((sum, one) => sum + one, 0) / sure.length,
	complete: true,
	words: text.split(' ').map((word, i) => ({
		text: word,
		bbox: { x: 100 * i, y: 100, w: WIDE, h: HIGH },
		certainty: sure[i],
	})),
	placed: true,
	...more,
});
const texts = (lines: readonly Pick<Line, 'text'>[]) => lines.map(({ text }) => text);
const wordsOf = ({ words = [] }: Pick<Line, 'words'>) =>
	words.map(({ text, bbox, certainty }) => [text, bbox.x, certainty]);

describe('a line that is divided', () => {
	it('is two as they were read, each with its words and with how sure the model was of these', () => {
		const line = lineOf('Kära Syster jag har', [0.9, 0.5, 0.8, 1]);
		const [one, other] = divided(line, ['Kära Syster', 'jag har'], false);
		expect(one).toMatchObject({ text: 'Kära Syster', placed: true, complete: true });
		expect(one!.confidence).toBeCloseTo(0.7);
		expect(other!.confidence).toBeCloseTo(0.9);
		expect(wordsOf(one!)).toEqual([
			['Kära', 0, 0.9],
			['Syster', 100, 0.5],
		]);
		expect(wordsOf(other!)).toEqual([
			['jag', 200, 0.8],
			['har', 300, 1],
		]);
		for (const part of [one!, other!]) {
			expect([part.edited, part.read, part.checked, part.stale]).toEqual(Array(4).fill(undefined));
			expect(isSeen(part)).toBe(false);
		}
	});

	it('has its tags on the words that they are of, in whichever part these are', () => {
		const tags = [
			{ kind: 'person', from: 1, to: 2 },
			{ kind: 'place', from: 3, to: 4 },
		];
		const line = lineOf('Kära Anna i Norge', [], { tags });
		const parts = divided(line, ['Kära Anna', 'i Norge'], false);
		expect(parts.map(({ tags }) => tags)).toEqual([
			[{ kind: 'person', from: 1, to: 2 }],
			[{ kind: 'place', from: 1, to: 2 }],
		]);
		const [above, below] = parts.map((part, id) => ({ ...part, id }));
		expect(joined(above!, below!, below!.text).tags).toEqual(tags);
	});

	it('may be more than two', () => {
		const parts = divided(lineOf('ett två tre fyra'), ['ett', 'två', 'tre fyra'], false);
		expect(texts(parts)).toEqual(['ett', 'två', 'tre fyra']);
		expect(parts.map(({ words }) => words?.length)).toEqual([1, 1, 2]);
	});

	it('was corrected before: each part knows what was read in it, and is no correction where that is the same', () => {
		const read = 'Kära Svster jag har fått';
		const line = lineOf('Kära Syster jag har fått', [], { edited: true, read });
		const parts = divided(line, ['Kära Syster', 'jag har', 'fått'], false);
		expect(parts.map(({ read, edited }) => [read, edited])).toEqual([
			['Kära Svster', true],
			[undefined, undefined],
			[undefined, undefined],
		]);
		// Whoever corrected the line has seen all of it.
		expect(parts.map(isSeen)).toEqual([true, true, true]);
	});

	it('and corrected in the same go is the person’s, and right where they left it', () => {
		const line = lineOf('Kära Svster jag har', [0.9, 0.2, 0.8, 0.4]);
		const [one, other] = divided(line, ['Kära Syster', 'jag har'], false);
		expect(one).toMatchObject({ read: 'Kära Svster', edited: true, stale: true });
		expect(other).toMatchObject({ checked: true });
		expect(other!.edited).toBeUndefined();
		expect(wordsOf(one!)).toEqual([
			['Kära', 0, undefined],
			['Syster', 100, undefined],
		]);
		expect([one!, other!].map(isSeen)).toEqual([true, true]);
	});

	it('in the middle of a word leaves its place to both halves, and is laid on the ink again', () => {
		const [one, other] = divided(lineOf('hafvaen god', [0.3, 0.9]), ['hafva', 'en god'], false);
		expect(wordsOf(one!)).toEqual([['hafva', 0, undefined]]);
		expect(wordsOf(other!)).toEqual([
			['en', 0, undefined],
			['god', 100, 0.9],
		]);
		expect([one!.stale, other!.stale, one!.edited, other!.edited]).toEqual([
			true,
			true,
			undefined,
			undefined,
		]);
	});

	it('that a person had found right is right in all its parts', () => {
		const parts = divided(lineOf('ett två', [], { checked: true }), ['ett', 'två'], false);
		expect(parts.map(({ checked }) => checked)).toEqual([true, true]);
	});

	it('that only a person has written was read in none of its parts', () => {
		const parts = divided(lineOf('ett två', [], { edited: true }), ['ett', 'två'], false);
		expect(parts.map(({ edited, read }) => [edited, read])).toEqual([
			[true, undefined],
			[true, undefined],
		]);
	});

	it('and was cut off misses only the end of its last part', () => {
		const line = lineOf('ett två', [], { complete: false, failed: 'cut off' });
		const parts = divided(line, ['ett', 'två'], false);
		expect(parts.map(({ complete, failed }) => [complete, failed])).toEqual([
			[true, undefined],
			[false, 'cut off'],
		]);
	});

	it('without words that are known keeps how sure the model was of the line', () => {
		const line = lineOf('ett två', [], { words: undefined });
		const parts = divided(line, ['ett', 'två'], false);
		expect(parts.map(({ words, confidence }) => [words, confidence])).toEqual([
			[undefined, 0.6],
			[undefined, 0.6],
		]);
	});

	describe('and has a box of its own', () => {
		const spans = (parts: readonly Pick<Line, 'bbox'>[]) =>
			parts.map(({ bbox: { x, w } }) => [x, x + w]);

		it('is cut between the words, and has no outline any more', () => {
			const line = lineOf('ett två tre');
			line.bbox.polygon = [{ x: 0, y: 100 }];
			const parts = divided(line, ['ett', 'två tre'], true);
			expect(spans(parts)).toEqual([
				[0, 95],
				[95, 1000],
			]);
			expect(parts[0]!.bbox).toEqual({ x: 0, y: 100, w: 95, h: HIGH, confidence: 0.9 });
		});

		it('is cut by the length of the texts where nobody knows where its words are', () => {
			const parts = divided(
				lineOf('abcdefgh ij', [], { words: undefined }),
				['abcdefgh', 'ij'],
				true,
			);
			expect(spans(parts)).toEqual([
				[0, 800],
				[800, 1000],
			]);
		});

		it('keeps that of its block otherwise', () => {
			const parts = divided(lineOf('ett två'), ['ett', 'två'], false);
			expect(spans(parts)).toEqual([
				[0, 1000],
				[0, 1000],
			]);
		});
	});
});

describe('two lines that are joined', () => {
	it('are the line again that was divided', () => {
		const line = lineOf('Kära Syster jag har', [0.9, 0.5, 0.8, 1]);
		for (const hasPlace of [true, false]) {
			const [one, other] = divided(line, ['Kära Syster', 'jag har'], hasPlace);
			const again = joined({ id: 4, ...one! }, { id: 9, ...other! }, 'jag har');
			expect(again).toEqual({ ...line, confidence: expect.closeTo(line.confidence) });
		}
	});

	it('keep what was read in both, and the doubts in the one that nobody has seen to', () => {
		const above = lineOf('jag har', [0.9, 0.2]);
		const below = lineOf('eder nu', [], { edited: true, read: 'edor nu' });
		const line = joined(above, below, 'eder nu');
		expect(line).toMatchObject({
			id: 4,
			text: 'jag har eder nu',
			edited: true,
			read: 'jag har\nedor nu',
		});
		expect(isSeen(line)).toBe(false);
		expect(line.words!.map(({ certainty }) => certainty)).toEqual([0.9, 0.2, undefined, undefined]);
	});

	it('are in doubt only where the one is that was not found right', () => {
		const above = lineOf('jag har', [0.3, 0.2], { checked: true });
		const line = joined(above, lineOf('eder nu', [0.5, 0.7]), 'eder nu');
		expect(line.words!.map(({ certainty }) => certainty)).toEqual([undefined, undefined, 0.5, 0.7]);
		expect(line.confidence).toBeCloseTo((1 + 1 + 0.5 + 0.7) / 4);
		expect([line.checked, isSeen(line)]).toEqual([undefined, false]);
		const both = joined(above, lineOf('eder', [0.5], { checked: true }), 'eder');
		expect([both.checked, isSeen(both)]).toEqual([true, true]);
	});

	it('take what the person has written in the lower one meanwhile', () => {
		const line = joined(lineOf('jag har', [0.9, 0.2]), lineOf('edor nu', [0.5, 0.7]), 'eder nu');
		expect(line).toMatchObject({
			text: 'jag har eder nu',
			edited: true,
			read: 'jag har\nedor nu',
			stale: true,
		});
		expect(line.words!.map(({ certainty }) => certainty)).toEqual([0.9, 0.2, undefined, undefined]);
	});

	it('say still that one of them was cut off, until the person has written it', () => {
		const cut = lineOf('ett två', [], { complete: false, failed: 'cut off' });
		const whole = lineOf('tre', []);
		const isCut = (line: Line): unknown[] => [line.complete, line.failed];
		expect(isCut(joined(cut, whole, 'tre'))).toEqual([false, 'cut off']);
		expect(isCut(joined(whole, cut, 'ett två'))).toEqual([false, 'cut off']);
		expect(isCut(joined(cut, whole, 'två tre'))).toEqual([true, undefined]);
	});

	it('are the upper one where nothing is left of the lower', () => {
		const line = joined(lineOf('jag har', [0.9, 0.2]), lineOf('x', [0.1]), '');
		expect([line.text, line.words?.length, line.read]).toEqual(['jag har', 2, 'jag har\nx']);
	});

	it('that a person has written both were never read', () => {
		const own = lineOf('ett', [], { edited: true });
		expect(joined(own, own, 'ett')).toMatchObject({ text: 'ett ett', edited: true });
		expect(joined(own, own, 'ett').read).toBeUndefined();
	});

	it('lie in a box round both, and are placed anew where one of them has no place yet', () => {
		const above = lineOf('ett');
		const below = lineOf('två', [], {
			bbox: { x: 50, y: 150, w: 1000, h: 60, confidence: 0.5 },
			placed: undefined,
		});
		const { bbox, placed } = joined(above, below, 'två');
		expect(bbox).toEqual({ x: 0, y: 100, w: 1050, h: 110, confidence: 0.5 });
		expect(placed).toBeUndefined();
	});

	it('without words that are known are as sure as both together, by their length', () => {
		const bare = { words: undefined };
		const above = lineOf('abcdef', [], { ...bare, confidence: 0.9 });
		const below = lineOf('ab', [], { ...bare, confidence: 0.5 });
		expect(joined(above, below, 'ab').confidence).toBeCloseTo(0.8);
		expect(joined(above, below, 'ab').words).toBeUndefined();
		// One that a person has written says nothing of it.
		expect(joined({ ...above, confidence: 0 }, below, 'ab').confidence).toBeCloseTo(0.5);
	});
});

it('a line that is divided or joined has another place, and the baseline of none', () => {
	const line = lineOf('Kära Syster');
	line.bbox.baseline = [
		{ x: 0, y: 130 },
		{ x: 190, y: 130 },
	];
	for (const part of divided(line, ['Kära', 'Syster'], true))
		expect(part.bbox).not.toHaveProperty('baseline');
	expect(joined(line, lineOf('jag har'), 'jag har').bbox).not.toHaveProperty('baseline');
});
