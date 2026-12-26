import { describe, expect, it } from 'vitest';
import { insideOf, isInside } from './even-odd.ts';

const EIGHT = [0, 0, 40, 40, 40, 0, 0, 40];
/** A square whose outline turns in at its lower left and crosses itself twice, so that the middle is wound twice. */
const CURL = [0, 0, 60, 0, 60, 60, 20, 60, 20, 20, 40, 20, 40, 40, 0, 40];

/** A stroke of `n` points about (50, 50), `turns` times round. */
const stroke = (n: number, turns: number): number[] =>
	Array.from({ length: n }, (_, k) => {
		const at = (k / n) * turns * 2 * Math.PI;
		const reach = 40 + 5 * Math.sin(7 * at);
		return [50 + reach * Math.cos(at), 50 + reach * Math.sin(at)];
	}).flat();

/** Numbers from 0 to 1, the same ones each run. */
function numbers(): () => number {
	let seed = 11;
	return () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}

/** Points of a `size` square, off any line through whole numbers, that the triangles of `outline`'s inside hold any
 *  other number of times than once where it is inside, and none where it is not. */
function misfilled(outline: number[], size: number, next: () => number): [number, number][] {
	const { triangles, added } = insideOf(outline);
	const points = [...outline, ...added];
	const side = (a: number, b: number, x: number, y: number): number =>
		(points[2 * b]! - points[2 * a]!) * (y - points[2 * a + 1]!) -
		(points[2 * b + 1]! - points[2 * a + 1]!) * (x - points[2 * a]!);
	const wrong: [number, number][] = [];
	for (let tried = 0; tried < 60; tried += 1) {
		const x = next() * size + 0.0137;
		const y = next() * size + 0.0071;
		let times = 0;
		for (let k = 0; k < triangles.length; k += 3) {
			const [a, b, c] = [triangles[k]!, triangles[k + 1]!, triangles[k + 2]!];
			const sides = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)];
			if (sides.every((v) => v > 0) || sides.every((v) => v < 0)) times += 1;
		}
		if (times !== (isInside(x, y, outline) ? 1 : 0)) wrong.push([x, y]);
	}
	return wrong;
}

describe('what is inside an outline', () => {
	it('is both lobes of a figure eight, and not the loop an outline makes within itself', () => {
		const at = (outline: number[], points: [number, number][]) =>
			points.map(([x, y]) => isInside(x, y, outline));
		expect(
			at(EIGHT, [
				[6, 20],
				[34, 20],
				[20, 6],
				[20, 34],
			]),
		).toEqual([true, true, false, false]);
		expect(
			at(CURL, [
				[10, 10],
				[50, 50],
				[30, 30],
			]),
		).toEqual([true, true, false]);
	});

	it.each([
		['a concave outline', [0, 0, 60, 0, 60, 60, 40, 60, 40, 20, 20, 20, 20, 60, 0, 60], false],
		['one that gives its first point again at its end', [0, 0, 60, 0, 60, 60, 0, 0], false],
		['one of 400 points', stroke(400, 1), false],
		['a figure eight', EIGHT, true],
		['a curl', CURL, true],
		['one of 400 points whose end runs over its start', stroke(400, 1.05), true],
	])('is cut into triangles that lie over no other: %s', (_, outline, crosses) => {
		expect(misfilled(outline, 100, numbers())).toEqual([]);
		// Only an outline that meets itself has corners that are not its own points.
		expect(insideOf(outline).added.length > 0).toBe(crosses);
	});

	it('is cut so for outlines whose edges touch, overlap and double back', () => {
		const next = numbers();
		for (let k = 0; k < 2000; k += 1) {
			const corners = 3 + Math.floor(next() * 8);
			const outline = Array.from({ length: 2 * corners }, () => Math.floor(next() * 7));
			expect(misfilled(outline, 6, next), JSON.stringify(outline)).toEqual([]);
		}
	});

	it('is cut only between its own points where the outline crosses itself too often to read every crossing', () => {
		const next = numbers();
		const inNoOrder = Array.from({ length: 1600 }, () => next() * 100);
		const { triangles, added } = insideOf(inNoOrder);
		expect(added).toEqual([]);
		expect(triangles.length).toBeGreaterThan(0);
	});
});
