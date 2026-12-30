import type { Pieces } from '@ra-atr/reading';
import { describe, expect, it } from 'vitest';
import { OtherWords, type Choice, type Follow, type Written } from './others';

const PIECES = ['<s>', '</s>', ' den', ' To', 'bias', 'bius', ' J', 'oh', 'ansson', 'on', '\n', ' &', ' Fo', 'us'];
const id = (piece: string): number => {
	const at = PIECES.indexOf(piece);
	if (at < 0) throw new Error(`No piece "${piece}"`);
	return at;
};
const pieces: Pieces = {
	token: (token) => PIECES[token],
	added: new Set(['<s>', '</s>']),
	bytes: Object.fromEntries(Array.from({ length: 128 }, (_, byte) => [String.fromCharCode(byte), byte])),
};
const choice = (piece: string, share: number): Choice => ({ token: id(piece), logProb: Math.log(share) });

/** An answer of these pieces, each with its share; the runners-up by the places of the pieces. */
const written = (
	tokens: readonly (readonly [string, number])[],
	runnersUp: Readonly<Record<number, readonly Choice[]>>,
): Written => ({
	ids: tokens.map(([piece]) => id(piece)),
	logProbs: tokens.map(([, share]) => Math.log(share)),
	runnersUp: new Map(Object.entries(runnersUp).map(([at, choices]) => [Number(at), choices])),
});

/** A reader that writes `after[piece]` after that piece, and a blank with the next word after any other. */
function reader(after: Readonly<Record<string, string>>) {
	const asked: [at: number, pieces: string[]][] = [];
	const follow: Follow = async (at, ids) => {
		asked.push([at, ids.map((token) => PIECES[token]!)]);
		return ids.map((token) => choice(after[PIECES[token]!] ?? ' den', 1));
	};
	return { follow, asked };
}

describe('what else a word may be', () => {
	it('is written on to its end by the reader', async () => {
		const answer = written([[' den', 1], [' To', 0.5], ['bias', 1], [' den', 1]], { 1: [choice(' Fo', 0.4)] });
		const { follow, asked } = reader({ ' Fo': 'bius' });
		expect(await new OtherWords(answer, pieces).all(follow)).toEqual([{ from: 1, to: 3, words: ['Fobius'] }]);
		// First with what stood there after it, and then with what it wrote instead.
		expect(asked).toEqual([
			[1, [' Fo', 'bias']],
			[2, ['bius']],
		]);
	});

	it('takes one call where the reader goes on as before', async () => {
		const answer = written([[' To', 0.5], ['bias', 1], [' den', 1]], { 0: [choice(' Fo', 0.4)] });
		const { follow, asked } = reader({ ' Fo': 'bias' });
		expect(await new OtherWords(answer, pieces).all(follow)).toEqual([{ from: 0, to: 2, words: ['Fobias'] }]);
		expect(asked).toHaveLength(1);
	});

	it('has the likeliest first, three at most, and none that is hardly likely', async () => {
		const answer = written([[' J', 1], ['oh', 0.4]], {
			1: [choice('on', 0.1), choice('us', 0.2), choice('bias', 0.15), choice('bius', 0.05), choice('ansson', 0.01)],
		});
		const [found] = await new OtherWords(answer, pieces).all(reader({}).follow);
		expect(found?.words).toEqual(['Jus', 'Jbias', 'Jon']);
	});

	it('may be the word without its end', async () => {
		const answer = written([[' J', 1], ['oh', 1], ['on', 0.5]], { 2: [choice(' den', 0.4)] });
		const { follow, asked } = reader({});
		expect(await new OtherWords(answer, pieces).all(follow)).toEqual([{ from: 0, to: 3, words: ['Joh'] }]);
		expect(asked).toEqual([]);
	});

	it('is asked for from the last word to the first, and told in their order', async () => {
		const answer = written([[' To', 0.5], [' den', 1], [' J', 0.5]], { 0: [choice(' Fo', 0.4)], 2: [choice(' To', 0.4)] });
		const { follow, asked } = reader({});
		const found = await new OtherWords(answer, pieces).all(follow);
		expect(found.map(({ from, words }) => [from, words])).toEqual([[0, ['Fo']], [2, ['To']]]);
		expect(asked.map(([at]) => at)).toEqual([2, 0]);
	});

	it('is not looked for where the model was sure, nor for a sign of the answer, nor once a person has had enough', async () => {
		const { follow, asked } = reader({});
		const other = { 0: [choice(' Fo', 0.2)] };
		const of = (piece: string, share: number) => new OtherWords(written([[piece, share]], other), pieces);
		expect(await of(' To', 0.75).all(follow)).toEqual([]);
		expect(await of(' &', 0.5).all(follow)).toEqual([]);
		expect(await of('</s>', 0.5).all(follow)).toEqual([]);
		expect(await of(' To', 0.5).all(follow, () => true)).toEqual([]);
		expect(asked).toEqual([]);
	});

	it('is given up where the reader finds no end to it', async () => {
		const answer = written([[' To', 0.5]], { 0: [choice(' Fo', 0.4)] });
		const { follow, asked } = reader({ ' Fo': 'us', us: 'us' });
		expect(await new OtherWords(answer, pieces).all(follow)).toEqual([]);
		expect(asked.length).toBeLessThanOrEqual(4);
	});
});
