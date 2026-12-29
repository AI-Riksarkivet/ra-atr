import { describe, expect, it } from 'vitest';
import { suggestionsIn, taggerPieces, WordCutter, type TaggerPiece } from './tagger.ts';

const VOCABULARY = [
	'[PAD]',
	'[UNK]',
	'[CLS]',
	'[SEP]',
	'(',
	',',
	'.',
	'1',
	'7',
	'Erich',
	'Lars',
	'##son',
	'från',
	'Näs',
	'kom',
	'Cellfängelset',
	'och',
	'den',
	'-',
];
const cutter = new WordCutter(VOCABULARY.join('\n'));
const pieces = (word: string): string[] => cutter.cut(word).ids.map((id) => VOCABULARY[id]!);

/** What the model says where these words begin a name (`person`), or go on with it (`+person`). */
function says(piece: TaggerPiece, of: Record<string, string[]>): Float32Array {
	const out = new Float32Array(piece.ids.length * 18);
	for (let i = 0; i < out.length; i += 3) out[i] = 1;
	for (const [word, all] of Object.entries(of))
		for (const each of all) {
			const kind = ['person', 'place', 'date'].indexOf(each.replace('+', ''));
			const id = piece.speaks[piece.words.findIndex(({ text }) => text === word)]!;
			out[(id * 6 + kind) * 3 + (each.startsWith('+') ? 2 : 1)] = 9;
		}
	return out;
}
const found = (lines: string[], of: Record<string, string[]>): string[] => {
	const [piece] = taggerPieces(lines, cutter);
	return suggestionsIn(says(piece!, of), piece!).map(
		({ line, kind, from, to }) =>
			`${line} ${kind} ${lines[line]!.match(/\S+/g)!.slice(from, to).join(' ')}`,
	);
};

describe('a word', () => {
	it('is cut into the pieces of the vocabulary: the longest first, each digit and sign alone', () => {
		expect(pieces('Larsson,')).toEqual(['Lars', '##son', ',']);
		expect(pieces('(17.')).toEqual(['(', '1', '7', '.']);
		expect(pieces('Ω')).toEqual(['[UNK]']);
	});

	it('is spoken for by its first letters, not by the bracket before them', () => {
		expect([cutter.cut('(Erich').speaks, cutter.cut('Erich,').speaks]).toEqual([1, 0]);
		expect(cutter.cut('.').speaks).toBe(0);
	});
});

describe('the pieces of a text', () => {
	it('end after a sentence, and hold no more than the model takes', () => {
		const text = `${'kom '.repeat(100)}Näs. ${'kom '.repeat(60)}`;
		expect(taggerPieces([text], cutter).map(({ words }) => words.length)).toEqual([101, 60]);
		const long = `${'1'.repeat(400)} ${'7'.repeat(400)} ${'1'.repeat(900)}`;
		const all = taggerPieces([long], cutter);
		expect(all.map(({ words }) => words.length)).toEqual([1, 1, 1]);
		expect(Math.max(...all.map(({ ids }) => ids.length))).toBe(512);
	});

	it('are none where nothing is written', () => {
		expect(taggerPieces(['', '  '], cutter)).toEqual([]);
	});
});

describe('what is suggested', () => {
	it('is a name of several words, and another where the next begins', () => {
		const of = { Erich: ['person'], Larsson: ['+person'], Lars: ['person'] };
		expect(found(['kom Erich Larsson Lars'], of)).toEqual([
			'0 person Erich Larsson',
			'0 person Lars',
		]);
	});

	it('is the person without the place that ends the name, and the place', () => {
		const of = { Erich: ['person'], från: ['+person'], 'Näs.': ['+person', 'place'] };
		expect(found(['Erich från Näs.'], of)).toEqual(['0 person Erich', '0 place Näs.']);
	});

	it('is the person alone where a place stands within the name, or is all of it', () => {
		const of = { Erich: ['person'], Näs: ['+person', 'place'], Larsson: ['+person'] };
		expect(found(['Erich Näs Larsson'], of)).toEqual(['0 person Erich Näs Larsson']);
		expect(found(['kom Näs'], { Näs: ['person', 'place'] })).toEqual(['0 person Näs']);
	});

	it('is one for each line that a name stands on, also where a word is divided', () => {
		const of = { Erich: ['person'], Larsson: ['+person'] };
		expect(found(['kom Erich', 'Larsson kom'], of)).toEqual(['0 person Erich', '1 person Larsson']);
		expect(found(['den Cellfän¬', 'gelset och'], { Cellfängelset: ['place'] })).toEqual([
			'0 place Cellfän¬',
			'1 place gelset',
		]);
	});
});
