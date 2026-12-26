import { describe, expect, it } from 'vitest';
import { arrangementFor, openingIn, turnIn, type Finding } from './finding.ts';

/** 128 columns with these likelihoods, the rest none. */
const columns = (at: Record<number, number>) =>
	Float32Array.from({ length: 128 }, (_, c) => at[c] ?? 0);

describe('openingIn', () => {
	it('finds the fold between the columns beside the likeliest one', () => {
		const found = openingIn(
			[0.6, 0.1, 0.1, 0.1, 0.05, 0.05],
			columns({ 64: 0.5, 65: 0.5, 100: 0.1 }),
		);
		expect(found.kind).toBe('two');
		expect(found.opening).toBeCloseTo(0.8);
		expect(found.fold).toBeCloseTo(65 / 128);
	});
	it('counts the three kinds of opening together', () => {
		// The likeliest single kind is no opening, but an opening is the likelier.
		const found = openingIn([0.15, 0.15, 0.25, 0.4, 0.05, 0], columns({ 3: 1 }));
		expect(found.kind).toBe('across');
		expect(found.opening).toBeCloseTo(0.55);
	});
	it('takes no columns from beyond the edge', () => {
		expect(openingIn([1, 0, 0, 0, 0, 0], columns({ 0: 1 })).fold).toBeCloseTo(0.5 / 128);
	});
});

describe('turnIn', () => {
	it('turns a page only when it is sure', () => {
		expect(turnIn([0.02, 0.95, 0.02, 0.01])).toBe(90);
		expect(turnIn([0.12, 0.88, 0, 0])).toBe(0);
	});
});

describe('arrangementFor', () => {
	const finding: Finding = { kind: 'two', opening: 0.9, fold: 0.51, turns: [0, 0] };
	it('cuts an opening at its fold', () => {
		expect(arrangementFor(finding)).toEqual({ as: 'pages', turn: 0, at: 0.51 });
		expect(arrangementFor({ ...finding, turns: [0, 90] })).toEqual({
			as: 'pages',
			turn: 0,
			at: 0.51,
			further: [0, 90],
		});
	});
	it('does only what is wanted', () => {
		const lying: Finding = { ...finding, turns: [0, 90] };
		expect(arrangementFor(lying, { cut: false, turn: true })).toEqual({ as: 'whole', turn: 0 });
		expect(arrangementFor(lying, { cut: true, turn: false })).toEqual({
			as: 'pages',
			turn: 0,
			at: 0.51,
		});
		const one: Finding = { kind: 'one', opening: 0.1, fold: 0.5, turns: [90] };
		expect(arrangementFor(one, { cut: true, turn: false })).toEqual({ as: 'whole', turn: 0 });
	});
	it('leaves another scan whole, and turns it where it lies on its side', () => {
		expect(arrangementFor({ kind: 'one', opening: 0.1, fold: 0.5, turns: [270] })).toEqual({
			as: 'whole',
			turn: 270,
		});
	});
});
