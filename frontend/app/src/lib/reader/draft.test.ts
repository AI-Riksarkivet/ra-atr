// The draft path's pure logic (src/lib/reader/draft.ts): the candidate walk, the rule row by row inside a verify
// block, and where a block stops. The whole loop against the Python loop's recorded reads: test/draft_loop.ts.
//
//   bunx vitest run src/lib/reader/draft.test.ts
import { describe, expect, test } from 'vitest';
import { MOST_CELLS } from '@ra-atr/reading';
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

describe('A model that is unsure of all it writes', () => {
	/** The choice is as likely as `alike` other tokens. */
	const among = (alike: number) => new Float32Array(V).map((_, i) => (i > 0 && i <= alike ? 20 : 0));
	const written = async (c: Chooser, alike: number, most: number) => {
		for (let n = 0; n < most; n++) if (c.keep(await c.choose(among(alike)))) return n + 1;
		return most;
	};
	test('is stopped once it has been so for long', async () => {
		const c = new Chooser([0], PLAIN, 4000);
		expect([await written(c, 4, 1000), c.isLost]).toEqual([257, true]);
	});
	test('writes on where it is only half sure, or was unsure for a while', async () => {
		const half = new Chooser([0], PLAIN, 4000);
		expect([await written(half, 2, 1000), half.isLost]).toEqual([1000, false]);
		const once = new Chooser([0], PLAIN, 4000);
		await written(once, 4, 150);
		expect([await written(once, 1, 1000), once.isLost]).toEqual([1000, false]);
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
	// ra-atr's own, from here on.
	test('the probability of each choice is the model\'s own, whatever the rule makes of the scores', async () => {
		const scores = [2, 1, 0, -1];
		const sum = scores.reduce((all, v) => all + Math.exp(v), 0);
		const row4 = () => Float32Array.from(scores);
		const plain = new Chooser([3], PLAIN, 10);
		await accept(plain, [0], row4);
		expect(plain.ids).toEqual([3, 0, 0]);
		for (const p of plain.logProbs) expect(Math.exp(p)).toBeCloseTo(Math.exp(2) / sum);
		// Id 0 was seen: the penalty makes id 1 the choice; the ban of a repeated pair does so for the next.
		const penalised = new Chooser([0], { repetitionPenalty: 4, noRepeatNgram: 0, forcedEos: false }, 10);
		expect(await penalised.choose(row4())).toBe(1);
		penalised.keep(1);
		expect(Math.exp(penalised.logProbs[0]!)).toBeCloseTo(Math.exp(1) / sum);
		const banned = new Chooser([0, 0], { repetitionPenalty: 1, noRepeatNgram: 2, forcedEos: false }, 10);
		expect(await banned.choose(row4())).toBe(1);
		banned.keep(1);
		expect(Math.exp(banned.logProbs[0]!)).toBeCloseTo(Math.exp(1) / sum);
	});
	const marks = {
		corners: [40, 41, 42],
		classes: new Set([45]),
		table: [30, 31],
		cells: new Map([
			[33, 1],
			[34, 4],
		]),
		rows: new Set([35]),
	};
	test('a block that repeats itself is closed with the best corner', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 3 }, 100, false, marks);
		const again = row(7, 42);
		again[41] = 9.5;
		const { kept } = await accept(c, [7, 7, 7, 7, 41, 7], () => again.slice());
		expect(kept).toEqual([7, 7, 7, 7, 41, 7, 7]);
	});
	/** What is written under a rule for tables when the model wants these, one after another, and else 20. */
	function writer(): (...wanted: number[]) => Promise<number[]> {
		const c = new Chooser([0], { ...PLAIN, noRepeatNgram: 3, tableNgram: 5 }, 100, false, marks);
		return async (...wanted) => {
			for (const token of wanted) c.keep(await c.choose(row(token, 20)));
			return c.ids.slice(-wanted.length);
		};
	}
	test('in the rows of a table only longer n-grams are banned', async () => {
		const write = writer();
		expect(await write(7, 8, 9, 7, 8, 9)).toEqual([7, 8, 9, 7, 8, 20]);
		// What says how many columns the table has is not in its rows yet.
		expect(await write(30, 31, 5, 5)).toEqual([30, 31, 5, 5]);
		expect(await write(33, 21, 22, 23, 21, 22, 23, 21, 22)).toEqual([33, 21, 22, 23, 21, 22, 23, 21, 20]);
		// The end of the block is the end of its rows.
		expect(await write(45, 11, 12, 13, 11, 12, 13)).toEqual([45, 11, 12, 13, 11, 12, 20]);
	});
	test('the rows of a table whose columns the model cannot count keep the smaller size', async () => {
		const write = writer();
		// One 5 for each column, until the rule says no.
		expect(await write(30, 31, 5, 5, 5, 5)).toEqual([30, 31, 5, 5, 5, 20]);
		expect(await write(33, 21, 22, 23, 21, 22, 23)).toEqual([33, 21, 22, 23, 21, 22, 20]);
	});
	/** So many cells of a row, no few of which are alike. */
	const cells = (count: number) => Array.from({ length: count }, (_, i) => [i % 7, 33, 8 + (i % 5)]).flat();
	const lost = [...cells(MOST_CELLS - 4), 34];
	/** What is written when the model wants these, one after another, and else 41. */
	const writes = async (c: Chooser, wanted: readonly number[]) => {
		for (const token of wanted) c.keep(await c.choose(row(token, 41)));
		return c.ids.slice(-wanted.length);
	};
	test('a table is closed in a row that goes on and on, and the page ended at the next such row', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 10 }, 1000, false, marks);
		const fits = [30, 31, ...cells(MOST_CELLS - 1), 35, ...cells(MOST_CELLS - 1), 35];
		expect(await writes(c, fits)).toEqual(fits);
		expect(await writes(c, [...lost, 5])).toEqual([...lost, 41]);
		// What ends the block, and the next one, are the model's own.
		const next = [12, 45, 30, 31, ...cells(MOST_CELLS - 1), 35];
		expect(await writes(c, next)).toEqual(next);
		expect(c.isLost).toBe(false);
		await writes(c, lost);
		const last = await c.choose(row(5, 41));
		expect([last, c.keep(last), c.isLost]).toEqual([EOS, true, true]);
	});
	test('a text that has many of the signs that a table has between its cells is no table', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 10 }, 5000, false, marks);
		const text = [5, ...cells(2 * MOST_CELLS), 45, 12, ...cells(2 * MOST_CELLS)];
		expect(await writes(c, text)).toEqual(text);
		// Nor is what comes after one, in a block of its own.
		const after = [45, 30, 31, ...cells(3), 35, 45, ...cells(2 * MOST_CELLS)];
		expect(await writes(c, after)).toEqual(after);
		expect(c.isLost).toBe(false);
	});
	test('one table that was asked for has ended with the first such row', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 10 }, 1000, false, marks, true);
		await writes(c, [40, 41, 30, 31, ...lost]);
		expect([await c.choose(row(5, 41)), c.isLost]).toEqual([EOS, true]);
	});
	test('a table that is asked for begins after the corner, whatever the draft proposes', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 3 }, 100, false, marks, true);
		const wants = [40, 41, 11, 12, 13];
		const written: number[] = [];
		while (written.length < wants.length) {
			const rest = wants.slice(written.length);
			written.push(...(await accept(c, rest.slice(0, -1), (i) => row(rest[i]!))).kept);
		}
		expect(written).toEqual([40, 41, 30, 31, 13]);
	});
	test('a picture with nothing on it is no table, though one is asked for', async () => {
		const c = new Chooser([0], { ...PLAIN, repetitionStop: 3 }, 100, false, marks, true);
		expect(await accept(c, [40, 41], () => row(EOS))).toEqual({ kept: [EOS], done: true });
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
