import { describe, expect, it } from 'vitest';
import { logSumExp } from '@ra-atr/reading';
import { Highest, type Row } from './highest';
import { Chooser, accept } from './draft';
import { EOS, PLAIN, type Rule } from './runner';

/** What the decoder says of a row, with so many of its highest scores: of equal ones the lower token first. */
function said(row: Float32Array, count: number): Float32Array {
	const tokens = Array.from(row.keys())
		.sort((a, b) => row[b]! - row[a]! || a - b)
		.slice(0, count);
	return Float32Array.from([logSumExp(row), ...tokens.map((token) => row[token]!), ...tokens]);
}

describe('Highest', () => {
	const row = Float32Array.from([1, 5, 3, 5, -2, 0]);

	it('has the highest scores with their tokens, and the least of them', () => {
		const highest = new Highest(said(row, 3));
		expect([...highest.tokens]).toEqual([1, 3, 2]);
		expect([...highest.scores]).toEqual([5, 5, 3]);
		expect(highest.least).toBe(3);
		expect(highest.scoreOf(3)).toBe(5);
		expect(highest.scoreOf(5)).toBeUndefined();
	});

	it('knows whether it is of a row', () => {
		const right = said(row, 3);
		expect(new Highest(right).isOf(row)).toBe(true);
		const wrong = (at: number, value: number) => new Highest(right.with(at, value)).isOf(row);
		expect(wrong(0, right[0]! + 0.01)).toBe(false); // the sum
		expect(wrong(1, 5.5)).toBe(false); // a score
		expect(wrong(4, 2)).toBe(false); // a token
		expect(wrong(0, NaN)).toBe(false);
		// The same token twice, and with that a higher one than the least left out.
		expect(new Highest(Float32Array.from([right[0]!, 5, 5, 3, 1, 1, 2])).isOf(row)).toBe(false);
		expect(new Highest(Float32Array.from([right[0]!, 5, 3, 1, 1, 2, 0])).isOf(row)).toBe(false);
		// Which of several with the least score it names is all the same.
		const ends = Float32Array.from([4, 2, 2, 2]);
		expect(new Highest(Float32Array.from([logSumExp(ends), 4, 2, 0, 3])).isOf(ends)).toBe(true);
	});
});

describe('A choice from the highest scores', () => {
	const V = 60;
	const marks = {
		corners: [50, 51, 52, 53],
		classes: new Set([55]),
		table: [30, 31],
		cells: new Map([[33, 1]]),
		rows: new Set<number>(),
	};
	/** Numbers that look like chance and are the same every time. */
	function chance(seed: number): () => number {
		let state = seed;
		return () => (state = (state * 48271) % 2147483647) / 2147483647;
	}

	const rules: Record<string, Rule> = {
		plain: PLAIN,
		'of the model for handwriting': {
			...PLAIN,
			noRepeatNgram: 3,
			tableNgram: 5,
			forcedEos: true,
			repetitionStop: 2,
		},
		'of the model for print': { ...PLAIN, repetitionPenalty: 1.1, forcedEos: true, repetitionStop: 2 },
	};

	it.each(Object.entries(rules))('is the one from all, whatever the rule: %s', async (_, rule) => {
		const random = chance(7);
		let fetched = 0;
		let chosen = 0;
		for (let page = 0; page < 60; page++) {
			const asTable = rule !== PLAIN && page % 5 === 0;
			const few = new Chooser([1, 2], rule, 40, false, marks, asTable);
			const every = new Chooser([1, 2], rule, 40, false, marks, asTable);
			for (let done = false; !done; ) {
				// A few tokens are wanted much more than the others, half of them again and again; scores come in steps, so that
				// some are equal, and lie around zero, where a penalty changes its way.
				const row = Float32Array.from({ length: V }, () => Math.round(random() * 40) / 8 - 3);
				for (let i = 0; i < 4; i++) row[Math.floor(random() * (page % 2 ? V : 8))]! += 4;
				const all = async () => (fetched++, row.slice());
				const given: Row = { highest: new Highest(said(row, 8)), all };
				const [token, same] = [await few.choose(given), await every.choose(row.slice())];
				expect(token).toBe(same);
				done = few.keep(token);
				expect(every.keep(same)).toBe(done);
				expect(few.logProbs.at(-1)).toBeCloseTo(every.logProbs.at(-1)!, 5);
				chosen++;
			}
		}
		expect(chosen).toBeGreaterThan(400);
		// Where the highest settle nothing all scores are asked for, and only there.
		if (rule === PLAIN) expect(fetched).toBe(0);
		else expect(fetched / chosen).toBeLessThan(0.3);
	});

	const inTurn = (...rows: Float32Array[]) => {
		const asked: number[] = [];
		const at = (i: number): Row => ({
			highest: new Highest(said(rows[i]!, 2)),
			all: async () => (asked.push(i), rows[i]!.slice()),
		});
		return { at, asked };
	};

	it('asks for all scores only when a token that is not among them could be it', async () => {
		const wants = (...best: number[]) =>
			Float32Array.from({ length: V }, (_, id) => (best.includes(id) ? 9 - best.indexOf(id) : 0));
		// 11 12 11 12: the last 12 is banned after 12 11 only where that was written before.
		const rule = { ...PLAIN, noRepeatNgram: 2 };
		const { at, asked } = inTurn(wants(11, 20), wants(12, 21), wants(11, 22), wants(12, 23), wants(EOS, 9));
		const { kept } = await accept(new Chooser([0], rule, 50), [11, 12, 11, 12], at);
		// Banned, the 12 leaves only the lowest of the two that are told: a third could have the same score.
		expect(kept).toEqual([11, 12, 11, 23]);
		expect(asked).toEqual([3]);
	});

	it('takes the probability of a token that is given from all scores, unless it is one of them', async () => {
		const row = Float32Array.from({ length: V }, (_, id) => (id === 7 ? 3 : id === 8 ? 2 : 0));
		const { at, asked } = inTurn(row, row);
		const last = new Chooser([0], { ...PLAIN, forcedEos: true }, 1);
		expect(await last.choose(at(0))).toBe(EOS);
		last.keep(EOS);
		expect(last.logProbs[0]).toBeCloseTo(-logSumExp(row), 5);
		expect(asked).toEqual([0]);
		const wanted = Float32Array.from({ length: V }, (_, id) => (id === EOS ? 2 : id === 7 ? 3 : 0));
		const told = inTurn(wanted);
		expect(await new Chooser([0], { ...PLAIN, forcedEos: true }, 1).choose(told.at(0))).toBe(EOS);
		expect(told.asked).toEqual([]);
	});
});
