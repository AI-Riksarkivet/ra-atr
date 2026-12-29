import { describe, expect, it } from 'vitest';
import { isSeen, taggedIn, type Tag } from '@ra-atr/document';
import type { Line } from '#lib/types.ts';
import { replacedIn } from './replaced.ts';

/** A line with a word box every 100 pixels, and how sure the model was of each word. */
const line = (text: string, sure: readonly number[] = [], more: Partial<Line> = {}): Line => ({
	id: 1,
	bbox: { x: 0, y: 0, w: 900, h: 40, confidence: 1 },
	text,
	confidence: 0.5,
	complete: true,
	...(sure.length > 0 && {
		words: (text.match(/\S+/g) ?? []).map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 0, w: 90, h: 40 },
			certainty: sure[i],
		})),
	}),
	...more,
});

/** The line with this put in place of each of those. */
function replaced(of: Line, ...changes: [what: string, by: string][]): Line {
	const now = replacedIn(
		of,
		changes.map(([what, by]) => {
			const from = of.text.indexOf(what);
			return { range: [from, from + what.length], by };
		}),
	);
	return { ...of, ...now };
}

const words = ({ words }: Line) =>
	words!.map(({ text, certainty, bbox }) => [text, certainty, bbox.x]);

describe('a word that is replaced', () => {
	it('is a correction that leaves what is known of the others', () => {
		const now = replaced(line('hos zing i dag', [0.9, 0.4, 0.5, 0.8]), ['zing', 'zink']);
		expect(now).toMatchObject({ text: 'hos zink i dag', edited: true, read: 'hos zing i dag' });
		expect(words(now)).toEqual([
			['hos', 0.9, 0],
			['zink', undefined, 100],
			['i', 0.5, 200],
			['dag', 0.8, 300],
		]);
		expect(now.confidence).toBeCloseTo((0.9 + 1 + 0.5 + 0.8) / 4);
		// Nobody has read the rest of the line.
		expect(isSeen(now)).toBe(false);
	});

	it('keeps the signs round it, and the rest of a longer word', () => {
		expect(replaced(line('(Johansons) hus'), ['Johanson', 'Johansson']).text).toBe(
			'(Johanssons) hus',
		);
	});

	it('is one of several in a line, whatever their lengths', () => {
		const now = replaced(line('a b c d', [0.1, 0.2, 0.3, 0.4]), ['b', 'bb bb'], ['d', 'e']);
		expect(now.text).toBe('a bb bb c e');
		expect(words(now)).toEqual([
			['a', 0.1, 0],
			['bb', undefined, 100],
			['bb', undefined, 100],
			['c', 0.3, 200],
			['e', undefined, 300],
		]);
	});

	it('leaves a line seen to that a person has seen to', () => {
		const corrected = line('hos zing', [], { edited: true, read: 'hoos zing' });
		expect(isSeen(replaced(corrected, ['zing', 'zink']))).toBe(true);
		const checked = replaced(line('hos zing', [0.4, 0.4], { checked: true }), ['zing', 'zink']);
		expect(checked).toMatchObject({ checked: true, edited: true });
		expect(checked.partly).toBeUndefined();
	});

	it('says nothing new where the same stands there, and is no correction where it was read so', () => {
		expect(replacedIn(line('hos zink'), [{ range: [4, 8], by: 'zink' }])).toBeNull();
		const back = replaced(line('hos zink', [], { edited: true, read: 'hos zing' }), [
			'zink',
			'zing',
		]);
		expect([back.edited, back.read, back.partly]).toEqual([undefined, undefined, undefined]);
	});

	it('does not finish a line that was read in part', () => {
		expect(replaced(line('hos zing', [], { complete: false }), ['zing', 'zink']).complete).toBe(
			false,
		);
	});

	it('stays in its cell of a table, whose other cells stay in doubt', () => {
		const now = replaced(line('12\tzing röd\t9', [0.5, 0.6, 0.4, 0.3]), ['zing', 'ren zink']);
		expect(now.text).toBe('12\tren zink röd\t9');
		expect(words(now).map(([, sure]) => sure)).toEqual([0.5, undefined, undefined, 0.4, 0.3]);
		expect(isSeen(now)).toBe(false);
	});
});

describe('the tags of a line in which a word is replaced', () => {
	const tags: Tag[] = [
		{ kind: 'date', from: 0, to: 1 },
		{ kind: 'person', from: 2, to: 4 },
		{ kind: 'place', from: 5, to: 6 },
	];
	const tagged = (...changes: [string, string][]) =>
		taggedIn(replaced(line('1882 for Anna Berg till Rom', [], { tags }), ...changes)).map(
			({ kind, text }) => `${kind}: ${text}`,
		);

	it('move with their words, behind one that is longer or shorter', () => {
		expect(tagged(['for', 'reste då'])).toEqual(['date: 1882', 'person: Anna Berg', 'place: Rom']);
		expect(tagged(['Anna Berg', 'Berg'])).toEqual(['date: 1882', 'person: Berg', 'place: Rom']);
		expect(tagged(['1882', 'år 1882'], ['Rom', 'staden Rom'])).toEqual([
			'date: år 1882',
			'person: Anna Berg',
			'place: staden Rom',
		]);
	});

	it('hold all of the new words where a part of theirs is replaced', () => {
		expect(tagged(['Berg', 'von Berg'])[1]).toBe('person: Anna von Berg');
		expect(tagged(['Anna', 'Anna Maria'])[1]).toBe('person: Anna Maria Berg');
		expect(tagged(['Berg', 'Borg'])[1]).toBe('person: Anna Borg');
	});

	it('hold what is left of theirs where more than that is replaced', () => {
		expect(tagged(['Berg till', 'Berg från och till'])[1]).toBe('person: Anna Berg');
		expect(tagged(['for Anna', 'då for Anna'])[1]).toBe('person: Anna Berg');
	});
});
