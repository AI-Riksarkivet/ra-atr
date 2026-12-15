// The draft path's pure logic (src/lib/reader/draft.ts): the candidate walk, the rule row by row inside a verify
// block, and where a block stops. The whole loop against the Python loop's recorded reads: test/draft_loop.ts.
//
//   npx vitest run src/lib/reader/draft.test.ts
import { describe, expect, test } from 'vitest';
import { Chooser, TOP_K, accept, walk } from './draft';
import { EOS, PLAIN, PUBLISHED } from './runner';

const V = 50;
/** Logits with `best` the largest (10), `second` next (9), the rest 0. */
function row(best: number, second = (best + 1) % V): Float32Array {
	const r = new Float32Array(V);
	r[best] = 10;
	r[second] = 9;
	return r;
}

describe('walk', () => {
	test('row 0 from index 0, then the row of the index picked before', () => {
		const k = 3;
		const candidates = new BigInt64Array(k * TOP_K);
		for (let i = 0; i < candidates.length; i++) candidates[i] = BigInt(100 + i);
		const scores = new Float32Array(k * TOP_K * TOP_K);
		/** Score of candidate c of position l after the index p picked at l - 1. */
		const at = (l: number, p: number, c: number) => (l * TOP_K + p) * TOP_K + c;
		// position 0, row 0: index 5 is best
		scores[at(0, 0, 5)] = 3;
		// a decoy in row 1 of position 0 (never read: the walk starts at row 0)
		scores[at(0, 1, 7)] = 9;
		// position 1, row 5 (after index 5): index 2 best
		scores[at(1, 5, 2)] = 1;
		// position 2, row 2: index 15 best; ties keep the first index
		scores[at(2, 2, 15)] = 4;
		scores[at(2, 0, 1)] = 99;
		expect(walk(candidates, scores, k)).toEqual([100 + 5, 100 + TOP_K + 2, 100 + 2 * TOP_K + 15]);
		const flat = new Float32Array(TOP_K * TOP_K).fill(1);
		expect(walk([7, ...Array<number>(TOP_K - 1).fill(8)], flat, 1)).toEqual([7]);
	});
});

describe('accept', () => {
	test('keeps choices up to the first that is not the next draft; that choice is kept too', async () => {
		const c = new Chooser([0], PLAIN, 100);
		const rows = [row(11), row(12), row(30), row(40)];
		const r = await accept(c, [11, 12, 13], (i) => rows[i]!);
		expect(r).toEqual({ kept: [11, 12, 30], done: false });
		expect(c.ids).toEqual([0, 11, 12, 30]);
	});
	test('all drafts right: the row after the last is the bonus', async () => {
		const c = new Chooser([0], PLAIN, 100);
		const rows = [row(11), row(12), row(13)];
		expect(await accept(c, [11, 12], (i) => rows[i]!)).toEqual({ kept: [11, 12, 13], done: false });
	});
	test('the end token stops the page inside a block', async () => {
		const c = new Chooser([0], PLAIN, 100);
		const rows = [row(11), row(EOS), row(13)];
		expect(await accept(c, [11, EOS, 13], (i) => rows[i]!)).toEqual({ kept: [11, EOS], done: true });
	});
	test('the limit forces the end token at its last place, inside a block', async () => {
		const c = new Chooser([0], PUBLISHED, 3);
		c.keep(5); // one generated already
		const rows = [row(11), row(12), row(13)];
		// generated 1 -> choose 11 (2nd), then the 3rd is forced to </s>
		expect(await accept(c, [11, 12], (i) => rows[i]!)).toEqual({ kept: [11, EOS], done: true });
	});
	test('the repetition penalty inside a block sees the drafts accepted before the row', async () => {
		// Row 1 prefers 11 over 12 by 10 vs 9.5; 11 was accepted at row 0, so the penalty (10/1.1 = 9.09) flips it.
		const c = new Chooser([0], { repetitionPenalty: 1.1, noRepeatNgram: 0, forcedEos: false }, 100);
		const r1 = new Float32Array(V);
		r1[11] = 10;
		r1[12] = 9.5;
		const r = await accept(c, [11, 11], (i) => (i === 0 ? row(11) : i === 1 ? r1 : row(20)));
		expect(r.kept).toEqual([11, 12]);
	});
	test('no 10-gram twice: the n-grams completed by accepted drafts ban inside the block', async () => {
		const rule = { repetitionPenalty: 1.0, noRepeatNgram: 3, forcedEos: false };
		const c = new Chooser([5, 6], rule, 100);
		// prompt 5 6, then 7 -> trigram (5 6 7); then 5 6 -> 7 would repeat (5 6 7): banned, 8 next best
		const rows = [row(7, 8), row(5), row(6), row(7, 8)];
		const r = await accept(c, [7, 5, 6, 7], (i) => rows[i]!);
		expect(r.kept).toEqual([7, 5, 6, 8]);
	});
	test('a stop from onKept ends the page', async () => {
		const c = new Chooser([0], PLAIN, 100);
		const rows = [row(11), row(12), row(13)];
		const r = await accept(
			c,
			[11, 12],
			(i) => rows[i]!,
			(t) => t === 12,
		);
		expect(r).toEqual({ kept: [11, 12], done: true });
	});
	test('the warm-up chooser does not stop at the end token', () => {
		const c = new Chooser([0], PLAIN, 3, true);
		expect(c.keep(EOS)).toBe(false);
		expect(c.keep(EOS)).toBe(false);
		expect(c.keep(EOS)).toBe(true);
	});
});
