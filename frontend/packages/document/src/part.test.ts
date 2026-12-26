import { describe, expect, it } from 'vitest';
import {
	pagePoint,
	pageRect,
	partSize,
	scanPoint,
	scanRect,
	type Part,
	type Turn,
} from './part.ts';

const TURNS: readonly Turn[] = [0, 90, 180, 270];
/** 300 x 400 of a scan of 1000 x 800, from (600, 100). */
const part = (turn: Turn): Part => ({
	rect: { x: 600, y: 100, w: 300, h: 400 },
	turn,
	scan: { width: 1000, height: 800 },
});

describe('a part of a scan', () => {
	it('has the size that the turn gives it', () => {
		expect(partSize(part(0))).toEqual({ width: 300, height: 400 });
		expect(partSize(part(90))).toEqual({ width: 400, height: 300 });
	});
	it('has at its top left what the turn brings there', () => {
		expect(TURNS.map((turn) => scanPoint(part(turn), { x: 0, y: 0 }))).toEqual([
			{ x: 600, y: 100 },
			// Turned clockwise, the lower left corner comes to the top.
			{ x: 600, y: 500 },
			{ x: 900, y: 500 },
			{ x: 900, y: 100 },
		]);
	});
	it.each(TURNS)('turned by %i: a point goes to the scan and back', (turn) => {
		const at = { x: 30, y: 70 };
		expect(pagePoint(part(turn), scanPoint(part(turn), at))).toEqual(at);
	});
	it.each(TURNS)('turned by %i: a rectangle goes to the scan and back', (turn) => {
		const rect = { x: 30, y: 70, w: 120, h: 10 };
		const there = scanRect(part(turn), rect);
		expect([there.w, there.h]).toEqual(turn % 180 === 0 ? [120, 10] : [10, 120]);
		expect(pageRect(part(turn), there)).toEqual(rect);
	});
});
