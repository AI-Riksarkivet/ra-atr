import { describe, expect, it } from 'vitest';
import {
	DRAFT_BOX,
	DRAFT_CIRCLE,
	DRAFT_CLOSED,
	DRAFT_IMAGE,
	DRAFT_SCREEN,
	DRAFT_SEGMENT,
	DRAFT_WORDS,
	Draft,
} from './draft.ts';

/** Record `r` of `draft`, read back as the shaders read it. */
function record(draft: Draft, r: number) {
	const at = r * DRAFT_WORDS;
	const w = draft.words;
	const f = draft.floats;
	return {
		p0: [f[at], f[at + 1]],
		p1: [f[at + 2], f[at + 3]],
		extra: w[at + 4],
		stroke: w[at + 5],
		kind: w[at + 6]! & 0xff,
		flags: (w[at + 6]! >> 8) & 0xff,
		first: w[at + 7],
		width: f[at + 8],
		fill: w[at + 9],
	};
}

const BLUE = 0x3b82f6;
/** `0xRRGGBB` and an alpha byte as the word `unpack4x8unorm` reads: r, g, b, a from the low byte up. */
const word = (rgb: number, alpha: number) =>
	((rgb >> 16) | (rgb & 0xff00) | ((rgb & 0xff) << 16) | (alpha << 24)) >>> 0;

describe('Draft', () => {
	it('writes a box by its centre and half size, and a handle by its half side on screen', () => {
		const draft = new Draft();
		draft.rect(10, 20, 30, 40, { stroke: BLUE, width: 2, fill: BLUE, fillAlpha: 0.1 });
		draft.handle(5, 6, 4, { stroke: BLUE, width: 1.5, fill: 0xffffff });
		expect(draft.count).toBe(2);
		expect(record(draft, 0)).toEqual({
			p0: [25, 40],
			p1: [15, 20],
			extra: 0,
			stroke: word(BLUE, 255),
			kind: DRAFT_BOX,
			flags: 0,
			first: 0,
			width: 2,
			fill: word(BLUE, 26),
		});
		expect(record(draft, 1)).toMatchObject({
			p0: [5, 6],
			p1: [2, 2],
			kind: DRAFT_BOX,
			flags: DRAFT_SCREEN,
			fill: word(0xffffff, 255),
		});
	});

	it('writes a circle with no outline as width 0 and its radius in image units when asked', () => {
		const draft = new Draft();
		draft.circle(1, 2, 10, { fill: 0x22c55e, fillAlpha: 0.3, imageUnits: true });
		expect(record(draft, 0)).toMatchObject({
			p0: [1, 2],
			p1: [10, 0],
			kind: DRAFT_CIRCLE,
			flags: DRAFT_IMAGE,
			width: 0,
			stroke: 0,
		});
	});

	it('writes a path as one segment a pair of points, each naming its count and first record, closed with a last segment back', () => {
		const draft = new Draft();
		draft.circle(0, 0, 1, { stroke: BLUE, width: 1 });
		draft.polyline([0, 0, 10, 0, 10, 10], false, { stroke: BLUE, width: 2 });
		draft.polyline([0, 0, 10, 0, 10, 10], true, { stroke: BLUE, width: 2 });
		expect(draft.count).toBe(1 + 2 + 3);
		const open = [1, 2].map((r) => record(draft, r));
		expect(open.map((r) => [r.p0, r.p1])).toEqual([
			[
				[0, 0],
				[10, 0],
			],
			[
				[10, 0],
				[10, 10],
			],
		]);
		expect(open.map((r) => [r.kind, r.flags, r.extra, r.first])).toEqual([
			[DRAFT_SEGMENT, 0, 2, 1],
			[DRAFT_SEGMENT, 0, 2, 1],
		]);
		const closed = [3, 4, 5].map((r) => record(draft, r));
		expect(closed.map((r) => [r.flags, r.extra, r.first])).toEqual([
			[DRAFT_CLOSED, 3, 3],
			[DRAFT_CLOSED, 3, 3],
			[DRAFT_CLOSED, 3, 3],
		]);
		expect([closed[2]!.p0, closed[2]!.p1]).toEqual([
			[10, 10],
			[0, 0],
		]);
		expect(draft.fills.length).toBe(0);
	});

	it('fills an open path over every point, its last reached as its last segment’s far end', () => {
		const draft = new Draft();
		draft.polyline([0, 0, 10, 0, 10, 10, 0, 10], false, {
			stroke: BLUE,
			width: 1,
			fill: BLUE,
			fillAlpha: 0.06,
		});
		// Three segments: points 0, 1 and 2 are their near ends (2r), point 3 the last one's far end (2 × 2 + 1).
		expect(draft.fills.length).toBe(6);
		expect(new Set(draft.fills)).toEqual(new Set([0, 2, 4, 5]));
	});

	it('fills a path that crosses itself from the ends of segments with no outline, written after its own', () => {
		const draft = new Draft();
		draft.polyline([0, 0, 4, 4, 4, 0, 0, 4], true, {
			stroke: BLUE,
			width: 1,
			fill: BLUE,
			fillAlpha: 0.06,
		});
		let filled = 0;
		for (let k = 0; k < draft.fills.length; k += 3) {
			const [a, b, c] = [...draft.fills.subarray(k, k + 3)].map((corner) => {
				const { p0, p1, ...rest } = record(draft, corner >> 1);
				expect(rest).toEqual({
					extra: 1,
					stroke: 0,
					kind: DRAFT_SEGMENT,
					flags: 0,
					first: corner >> 1,
					width: 0,
					fill: word(BLUE, 15),
				});
				return (corner & 1 ? p1 : p0) as [number, number];
			});
			filled += Math.abs((b![0] - a![0]) * (c![1] - a![1]) - (c![0] - a![0]) * (b![1] - a![1])) / 2;
		}
		// The figure eight's two lobes of 4 each.
		expect(filled).toBe(8);
	});

	it('draws nothing after clear, and counts every change', () => {
		const draft = new Draft();
		draft.polyline([0, 0, 10, 0, 10, 10], true, { stroke: BLUE, width: 1, fill: BLUE });
		const drawn = draft.version;
		draft.clear();
		expect({ count: draft.count, fills: draft.fills.length }).toEqual({ count: 0, fills: 0 });
		expect(draft.version).toBeGreaterThan(drawn);
		const cleared = draft.version;
		draft.clear();
		expect(draft.version).toBe(cleared);
	});
});
