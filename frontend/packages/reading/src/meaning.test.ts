import { describe, expect, it } from 'vitest';
import { likeness, piecesOf, rowOf, SAGA, SMALL } from './meaning.ts';

/** What the model says of a piece that points along these of its numbers. */
function said(...pieces: Readonly<Record<number, number>>[]): Float32Array {
	const all = new Float32Array(pieces.length * SMALL.numbers);
	for (const [piece, along] of pieces.entries())
		for (const [i, x] of Object.entries(along)) all[piece * SMALL.numbers + Number(i)] = x;
	return all;
}

describe('the row of a text', () => {
	it('is the mean of what is said of its pieces', () => {
		const row = rowOf(said({ 0: 1 }, { 1: 0.5 }, { 1: 0.5 }), SMALL);
		expect(row).toHaveLength(SMALL.numbers);
		expect(Array.from(row.subarray(0, 3))).toEqual([127, 127, 0]);
	});

	it('is as like another as the numbers in full were, however long either is', () => {
		const question = rowOf(said({ 0: 0.01 }), SMALL);
		expect(likeness(question, rowOf(said({ 0: 6, 1: 8 }), SMALL))).toBeCloseTo(0.6, 2);
		expect(likeness(question, rowOf(said({ 0: -2 }), SMALL))).toBeCloseTo(-1);
		expect(likeness(question, question)).toBeCloseTo(1);
	});

	it('has the first numbers only of what a model gives more of', () => {
		const said = new Float32Array(SAGA.gives);
		said[1] = 0.5;
		said[SAGA.numbers] = 0.9;
		const row = rowOf(said, SAGA);
		expect(row).toHaveLength(SAGA.numbers);
		expect(Array.from(row.subarray(0, 3))).toEqual([0, 127, 0]);
	});

	it('of nothing is like nothing', () => {
		const none = rowOf(said({}), SMALL);
		expect(likeness(none, none)).toBe(0);
	});
});

it('a text that is too long loses its end, but not the sign that ends it', () => {
	const pieces = piecesOf([0, ...Array.from({ length: 900 }, () => 7), 2]);
	expect(pieces).toHaveLength(512);
	expect([pieces[0], pieces[510], pieces[511]]).toEqual([0, 7, 2]);
	expect(piecesOf([0, 7, 2])).toEqual([0, 7, 2]);
});
