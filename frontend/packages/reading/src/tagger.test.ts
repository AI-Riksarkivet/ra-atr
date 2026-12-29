import { describe, expect, it } from 'vitest';
import {
	suggestionsIn,
	taggerPieces,
	WordCutter,
	type TaggerPiece,
	type Wanted,
	TAGGER_SIZES,
	taggerInputs,
} from './tagger.ts';

const VOCABULARY: [string, number][] = [
	['[UNK]', 0],
	['[P]', 0],
	['[E]', 0],
	['[DESCRIPTION]', 0],
	['[SEP_TEXT]', 0],
	['▁', -2],
	['▁(', -4],
	[')', -4],
	[',', -4],
	['.', -4],
	[':', -4],
	['e', -6],
	['ntities', -9],
	['▁person', -8],
	['▁skep', -9],
	['p', -7],
	['▁Lars', -8],
	['son', -7],
	['▁Larsso', -12],
	['n', -6],
	['▁kom', -7],
	['▁Näs', -8],
	['Cellfängelset', -9],
];
const cutter = new WordCutter({ unk_id: 0, vocab: VOCABULARY });
const named = (ids: readonly number[]): string[] => ids.map((id) => VOCABULARY[id]![0]);
const person: Wanted = { kind: 'person', from: 0.5 };
const place: Wanted = { kind: 'place', from: 0.5 };
const ship: Wanted = { kind: 'skepp', from: 0.5 };

/** What the model says when it is this sure (of 1) that these words are of these kinds. */
/** `unlikely`: the parts that no name begins at. */
function says(
	piece: TaggerPiece,
	wanted: readonly Wanted[],
	of: [string, string, number][],
	unlikely: readonly string[] = [],
) {
	const out = new Float32Array((piece.spans.length / 2) * wanted.length).fill(-9);
	for (const [text, kind, sure] of of) {
		const at = Array.from({ length: piece.spans.length / 2 }, (_, i) => i).find(
			(i) => piece.parts.slice(piece.spans[2 * i], piece.spans[2 * i + 1]).join(' ') === text,
		)!;
		out[at * wanted.length + wanted.findIndex((one) => one.kind === kind)] = Math.log(
			sure / (1 - sure),
		);
	}
	const places = Array.from({ length: piece.parts.length + 1 }, (_, place) => place);
	const begins = places.flatMap((place) =>
		wanted.map(() => (unlikely.includes(piece.parts[place] ?? '') ? -9 : 0)),
	);
	return { out, begins, ends: begins.map(() => 0) };
}
const found = (
	lines: string[],
	wanted: Wanted[],
	of: [string, string, number][],
	unlikely?: string[],
): string[] => {
	const [piece] = taggerPieces(lines, wanted, cutter);
	return suggestionsIn(says(piece!, wanted, of, unlikely), piece!, wanted).map(
		({ line, kind, from, to }) =>
			`${line} ${kind} ${lines[line]!.match(/\S+/g)!.slice(from, to).join(' ')}`,
	);
};

describe('a word', () => {
	it('is cut where its pieces are the likeliest together, not where the longest begins', () => {
		expect(named(cutter.cut('Larsson'))).toEqual(['▁Lars', 'son']);
	});

	it('has one unknown piece for letters in a row that the vocabulary lacks', () => {
		expect(named(cutter.cut('ΩΩp'))).toEqual(['▁', '[UNK]', 'p']);
	});
});

describe('what the model is asked', () => {
	it('is the kinds, what they are where that is said, and then the text', () => {
		const wanted = [person, { ...ship, what: 'person, kom' }];
		const [piece] = taggerPieces(['Lars kom'], wanted, cutter);
		expect(named(piece!.ids).join(' ')).toBe(
			'▁( [P] ▁ e ntities [DESCRIPTION] ▁skep p : ▁person , ▁kom ▁( [E] ▁person [E] ▁skep p ▁ ) ▁ ) [SEP_TEXT] ▁Lars ▁kom ▁ .',
		);
		expect(piece!.kinds.map((at) => VOCABULARY[piece!.ids[at]!]![0])).toEqual(['[E]', '[E]']);
		expect(named(piece!.starts.map((at) => piece!.ids[at]!))).toEqual(['▁Lars', '▁kom', '▁']);
	});

	it('has signs apart from the words, and a full stop at the end where the text has none', () => {
		const parts = (text: string) => taggerPieces([text], [person], cutter)[0]!.parts;
		expect(parts('(Lars-Näs, d. 3/5')).toEqual('( Lars-Näs , d . 3 / 5 .'.split(' '));
		expect(parts('Näs!')).toEqual(['Näs', '!']);
	});

	it('never goes over the sizes that a graphics card is given', () => {
		const signs = taggerPieces(['(.,;:!) '.repeat(150)], [person], cutter);
		expect(signs.length).toBeGreaterThan(1);
		for (const { ids, starts, spans } of signs) {
			expect(ids.length).toBeLessThanOrEqual(TAGGER_SIZES.s);
			expect(starts.length).toBeLessThanOrEqual(TAGGER_SIZES.l);
			expect(spans.length / 2).toBeLessThanOrEqual(TAGGER_SIZES.c);
		}
		const words = signs.map(({ words }) => words.length).reduce((a, b) => a + b);
		expect(words).toBe(150);
	});

	it('is filled up for a card, and says which numbers are real', () => {
		const [piece] = taggerPieces(['Lars kom'], [person], cutter);
		const [just, full] = [taggerInputs(piece!, false), taggerInputs(piece!, true)];
		expect(just.ids).toEqual({ numbers: piece!.ids, dims: [1, piece!.ids.length] });
		expect(full.ids!.dims).toEqual([1, TAGGER_SIZES.s]);
		expect(full.ids!.numbers.slice(0, piece!.ids.length)).toEqual(piece!.ids);
		const real = full.words_mask!.numbers.filter((each) => each === 1);
		expect(real).toHaveLength(piece!.starts.length);
		expect(full.spans!.dims).toEqual([TAGGER_SIZES.c, 2]);
	});

	it('is a piece at a time, each ended after a sentence', () => {
		const text = `${'kom '.repeat(100)}Näs. ${'kom '.repeat(60)}`;
		const pieces = taggerPieces([text], [person], cutter);
		expect(pieces.map(({ words }) => words.length)).toEqual([101, 60]);
	});

	it('is nothing where nothing is written, or nothing is looked for', () => {
		expect(taggerPieces(['', '  '], [person], cutter)).toEqual([]);
		expect(taggerPieces(['Lars'], [], cutter)).toEqual([]);
	});
});

describe('what is suggested', () => {
	it('is what the model is sure enough of, for each kind', () => {
		const of: [string, string, number][] = [
			['Lars', 'person', 0.6],
			['Näs', 'place', 0.6],
		];
		expect(found(['Lars kom Näs'], [person, { ...place, from: 0.7 }], of)).toEqual([
			'0 person Lars',
		]);
	});

	it('is the surest of those of a kind that lie over each other', () => {
		const of: [string, string, number][] = [
			['Lars', 'person', 0.7],
			['Lars Larsson', 'person', 0.9],
		];
		expect(found(['kom Lars Larsson, kom'], [person], of)).toEqual(['0 person Lars Larsson,']);
	});

	it('begins only where a name is likely to: the model has learned to judge no others', () => {
		const lines = [`och Lars ${'kom '.repeat(40)}`];
		const of: [string, string, number][] = [
			['och Lars', 'person', 0.9],
			['Lars', 'person', 0.6],
		];
		expect(found(lines, [person], of)).toEqual(['0 person och Lars']);
		expect(found(lines, [person], of, ['och'])).toEqual(['0 person Lars']);
	});

	it('is the person without the place that ends the name, and the place', () => {
		const of: [string, string, number][] = [
			['Lars från Näs', 'person', 0.9],
			['Näs', 'place', 0.8],
		];
		expect(found(['Lars från Näs.'], [person, place], of)).toEqual([
			'0 person Lars',
			'0 place Näs.',
		]);
	});

	it('is the person alone where another name stands within the name, or is all of it', () => {
		const within: [string, string, number][] = [
			['Lars Näs Larsson', 'person', 0.6],
			['Näs', 'place', 0.9],
		];
		expect(found(['Lars Näs Larsson'], [person, place], within)).toEqual([
			'0 person Lars Näs Larsson',
		]);
		const all: [string, string, number][] = [
			['Näs', 'person', 0.6],
			['Näs', 'place', 0.9],
		];
		expect(found(['kom Näs'], [person, place], all)).toEqual(['0 person Näs']);
	});

	it('is of a kind that the person has made, the surest first where two claim a word', () => {
		const of: [string, string, number][] = [
			['Näs', 'place', 0.6],
			['Näs', 'skepp', 0.9],
		];
		expect(found(['kom Näs'], [place, ship], of)).toEqual(['0 skepp Näs']);
	});

	it('is one for each line that a name stands on, also where a word is divided', () => {
		expect(found(['kom Lars', 'Larsson kom'], [person], [['Lars Larsson', 'person', 0.9]])).toEqual(
			['0 person Lars', '1 person Larsson'],
		);
		expect(
			found(['den Cellfän¬', 'gelset och'], [place], [['Cellfängelset', 'place', 0.9]]),
		).toEqual(['0 place Cellfän¬', '1 place gelset']);
	});
});
