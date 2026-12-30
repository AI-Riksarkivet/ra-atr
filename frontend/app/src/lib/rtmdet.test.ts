import { describe, expect, it } from 'vitest';
import { parseRTMDetOutput } from './rtmdet.ts';

/** The model's answer with a box of these distances (left, top, right, bottom) at some of its 8400 anchors. */
function answer(boxes: { anchor: number; score: number; box: [number, number, number, number] }[]) {
	const scores = new Float32Array(8400).fill(-10);
	const distances = new Float32Array(8400 * 4);
	for (const { anchor, score, box } of boxes) {
		scores[anchor] = Math.log(score / (1 - score));
		distances.set(box, anchor * 4);
	}
	return { scores, distances };
}

/** Of a picture that was made half as large to fit the model's 640. */
const regionsOf = (
	{ scores, distances }: ReturnType<typeof answer>,
	picture: { width: number; height: number },
) => parseRTMDetOutput(scores, distances, 8400, 1, 640, 0.5, picture, 0.3, 0.6, ['text_region']);

/** The anchor of the finest grid at (x, y) of the model's picture. */
const at = (x: number, y: number): number => (y / 8) * 80 + x / 8;

describe('parseRTMDetOutput', () => {
	it("gives a box in the picture's own pixels", () => {
		const found = answer([{ anchor: at(80, 40), score: 0.9, box: [30, 20, 50, 60] }]);
		expect(regionsOf(found, { width: 1280, height: 1280 })).toEqual([
			{ label: 'text_region', confidence: expect.closeTo(0.9), x: 100, y: 40, w: 160, h: 160 },
		]);
	});

	it('cuts a box at the edges of the picture', () => {
		const found = answer([{ anchor: at(80, 40), score: 0.9, box: [100, 50, 900, 900] }]);
		const [{ x, y, w, h }] = regionsOf(found, { width: 1280, height: 300 });
		expect({ x, y, w, h }).toEqual({ x: 0, y: 0, w: 1280, h: 300 });
	});

	it('takes two boxes for one region where they differ only outside the picture', () => {
		const found = answer([
			{ anchor: at(80, 40), score: 0.9, box: [60, 40, 400, 120] },
			{ anchor: at(88, 40), score: 0.8, box: [68, 40, 392, 560] },
		]);
		expect(regionsOf(found, { width: 1280, height: 300 })).toHaveLength(1);
	});

	it('takes a box that lies mostly in another into it, so that no line is read twice', () => {
		const found = answer([
			{ anchor: at(80, 40), score: 0.9, box: [60, 30, 200, 100] },
			{ anchor: at(80, 200), score: 0.4, box: [60, 140, 200, 300] },
		]);
		// The smaller one begins above the other: its first line is not lost.
		expect(regionsOf(found, { width: 1280, height: 1280 })).toEqual([
			{ label: 'text_region', confidence: expect.closeTo(0.9), x: 40, y: 20, w: 520, h: 980 },
		]);
	});

	it('leaves two boxes that only touch each other as they are', () => {
		const found = answer([
			{ anchor: at(80, 40), score: 0.9, box: [60, 40, 200, 60] },
			{ anchor: at(80, 200), score: 0.8, box: [60, 120, 200, 300] },
		]);
		expect(regionsOf(found, { width: 1280, height: 1280 })).toHaveLength(2);
	});

	it('leaves out a box that lies wholly in the padding', () => {
		const found = answer([{ anchor: at(80, 400), score: 0.9, box: [30, 20, 50, 60] }]);
		expect(regionsOf(found, { width: 1280, height: 300 })).toEqual([]);
	});
});
