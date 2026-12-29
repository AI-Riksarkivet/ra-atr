import { describe, expect, it } from 'vitest';
import { carryTags, cutTags, joinTags, taggedIn, tagKind, withTag, wordsTouched } from './tags.ts';

const text = 'Kära Anna Maria, i Stockholm den 3 maj.';
const person = { kind: 'person', from: 1, to: 3 };
const place = { kind: 'place', from: 4, to: 5 };
const named = (text: string, tags = [person, place] as (typeof person)[] | undefined) =>
	taggedIn({ text, tags }).map(({ kind, text }) => `${kind}: ${text}`);

describe('where a tag stands', () => {
	it('is on its words, without the signs round them', () => {
		expect(named(text)).toEqual(['person: Anna Maria', 'place: Stockholm']);
		expect(taggedIn({ text, tags: [person] })[0]!.range).toEqual([5, 15]);
	});
	it('is all of what has no letters', () => {
		expect(named('? !', [{ ...person, from: 0, to: 1 }])).toEqual(['person: ?']);
	});
	it('is nowhere where its words are gone', () => {
		expect(named('Kära')).toEqual([]);
	});
	it('takes in every word that is touched', () => {
		expect(wordsTouched(text, [7, 11])).toEqual([1, 3]);
		expect(wordsTouched(text, [4, 5])).toBeNull();
		expect(wordsTouched('', [0, 0])).toBeNull();
	});
});

describe('a tag that is put on words', () => {
	it('takes the place of those that it touches, and leaves the others', () => {
		expect(withTag({ text, tags: [person, place] }, [2, 3], 'ship')).toEqual([
			{ kind: 'ship', from: 2, to: 3 },
			place,
		]);
	});
	it('can be taken off again', () => {
		expect(withTag({ text, tags: [person] }, [1, 2], null)).toBeUndefined();
	});
	it('is one for each cell of a table', () => {
		expect(withTag({ text: 'Anna Berg\t12\tErik' }, [1, 4], 'person')).toEqual([
			{ kind: 'person', from: 1, to: 2 },
			{ kind: 'person', from: 2, to: 3 },
			{ kind: 'person', from: 3, to: 4 },
		]);
	});
});

describe('a corrected line', () => {
	const after = (next: string) => named(next, carryTags([person, place], text, next));
	it('keeps its tags on the words that stand for those before', () => {
		expect(after('Min kära Anna Maria, i Stockholm den 3 maj.')).toEqual([
			'person: Anna Maria',
			'place: Stockholm',
		]);
		expect(after('Kära Anna Marie, i Stokholm den 3 maj.')).toEqual([
			'person: Anna Marie',
			'place: Stokholm',
		]);
	});
	it('keeps them where a word is made two, or two are made one', () => {
		expect(after('Kära AnnaMaria, i Stock holm den 3 maj.')).toEqual([
			'person: AnnaMaria',
			'place: Stock holm',
		]);
	});
	it('has none where the words are gone', () => {
		expect(after('Kära Anna Maria, den 3 maj.')).toEqual(['person: Anna Maria']);
		expect(carryTags([person], text, '')).toBeUndefined();
	});
});

it('goes with its words where a line is divided, and where two are made one', () => {
	expect(cutTags([person, place], [0, 2])).toEqual([{ kind: 'person', from: 1, to: 2 }]);
	expect(cutTags([person, place], [2, 8])).toEqual([
		{ kind: 'person', from: 0, to: 1 },
		{ kind: 'place', from: 2, to: 3 },
	]);
	expect(joinTags([{ text: 'Till' }, { text: 'Kära Anna', tags: [{ ...person, to: 2 }] }])).toEqual(
		[{ kind: 'person', from: 2, to: 3 }],
	);
	expect(joinTags([{ text: 'Till' }])).toBeUndefined();
});

it('has a name for a kind that every file can hold', () => {
	expect(tagKind('  Ship ')).toBe('ship');
	expect(tagKind('fartygets {namn};')).toBe('fartygets namn');
	expect(tagKind('Örlogs-skepp 2')).toBe('örlogs-skepp 2');
	expect(tagKind('{;}')).toBeNull();
	expect(tagKind('12')).toBeNull();
	expect(tagKind('structure')).toBeNull();
});
