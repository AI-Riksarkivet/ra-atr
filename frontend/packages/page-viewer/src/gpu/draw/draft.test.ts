import { describe, expect, it } from 'vitest';
import { DRAFT_BOX, DRAFT_SCREEN, DRAFT_WORDS, Draft } from './draft.ts';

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
