import { describe, expect, it } from 'vitest';
import { partsOf, wholeOf } from '@ra-atr/document';
import type { Line, LineGroup, PageRead } from '#lib/types.ts';
import { linesOutside, moveText, type Reading } from './move-text.ts';

const scan = { width: 2000, height: 1000 };
const whole = wholeOf(scan);
const halves = partsOf({ as: 'pages', turn: 0, at: 0.5 }, scan);

const line = (id: number, x: number, y: number, more: Partial<Line> = {}): Line => ({
	id,
	bbox: { x, y, w: 400, h: 40, confidence: 0.9 },
	text: `line ${id}`,
	confidence: 0.8,
	complete: true,
	...more,
});
const group = (id: string, lineIds: number[], more: Partial<LineGroup> = {}): LineGroup => ({
	id,
	name: id,
	lineIds,
	collapsed: false,
	...more,
});
const reading = (groups: LineGroup[], lines: Line[], reads: PageRead[] = []): Reading => ({
	groups,
	lines,
	groupCounter: groups.length,
	lineCounter: lines.length,
	reads,
	readCounter: reads.length,
});
const texts = ({ groups, lines }: Reading) =>
	groups.map(({ lineIds }) => lineIds.map((id) => lines.find((line) => line.id === id)?.text));

/** A region on each page, and one that lies over both. */
const lines = () =>
	reading(
		[
			group('group-1', [0], { rect: { x: 100, y: 0, w: 500, h: 100 } }),
			group('group-2', [1], { rect: { x: 1200, y: 0, w: 500, h: 100 } }),
			group('group-3', [2, 3], { rect: { x: 100, y: 200, w: 1700, h: 100 } }),
		],
		[line(0, 100, 10), line(1, 1200, 10), line(2, 100, 210), line(3, 1300, 220, { edited: true })],
	);

/** One block of the page reader's over both pages; what is known of its lines is where their words stand. */
function block(): Reading {
	const rect = { x: 100, y: 100, w: 1800, h: 800 };
	const at = (x: number) => ({
		words: [{ text: 'ord', bbox: { x, y: 300, w: 80, h: 30 } }],
		bbox: { ...rect, confidence: 0 },
	});
	const none = { bbox: { ...rect, confidence: 0 } };
	const read: PageRead = {
		id: 'read-1',
		rect: whole.rect,
		whole: true,
		status: 'done',
		fitSide: 900,
		groupIds: ['group-1'],
	};
	return reading(
		[group('group-1', [0, 1, 2, 3], { rect, reader: true, readId: 'read-1' })],
		[line(0, 0, 0, none), line(1, 0, 0, at(150)), line(2, 0, 0, at(1500)), line(3, 0, 0, none)],
		[read],
	);
}

describe('moveText', () => {
	it('puts each line on the page it stands on, in that page’s pixels', () => {
		const from = [{ ...lines(), part: whole }];
		const pages = moveText(from, halves);
		expect(pages.map(texts)).toEqual([
			[['line 0'], ['line 2']],
			[['line 1'], ['line 3']],
		]);
		expect(linesOutside(from, halves)).toBe(0);
		const [, right] = pages;
		expect(right.lines[1]).toMatchObject({ id: 1, bbox: { x: 300, y: 220 }, edited: true });
		// The region that lay over both is cut with the scan.
		expect(pages.map(({ groups }) => groups[1].rect)).toEqual([
			{ x: 100, y: 200, w: 900, h: 100 },
			{ x: 0, y: 200, w: 800, h: 100 },
		]);
		expect(right).toMatchObject({ groupCounter: 2, lineCounter: 2 });
	});

	it('goes by the words where a block’s lines have no places, and by the lines beside them', () => {
		const pages = moveText([{ ...block(), part: whole }], halves);
		expect(pages.map(texts)).toEqual([[['line 0', 'line 1']], [['line 2', 'line 3']]]);
		const [, right] = pages;
		expect(right.lines[0].words).toEqual([{ text: 'ord', bbox: { x: 500, y: 300, w: 80, h: 30 } }]);
		// Its lines carry the block's own rectangle, here as before.
		expect(right.lines[0].bbox).toMatchObject({ x: 0, y: 100, w: 900, h: 800 });
		expect(right.reads).toEqual([
			{
				id: 'read-1',
				rect: { x: 0, y: 0, w: 1000, h: 1000 },
				whole: true,
				status: 'done',
				groupIds: ['group-1'],
			},
		]);
	});

	it('brings both pages together again, the left one first, every id its own', () => {
		const cut = moveText([{ ...block(), part: whole }], halves);
		const pages = moveText(
			cut.map((page, i) => ({ ...page, part: halves[i] })),
			[whole],
		);
		const [page] = pages;
		expect(texts(page)).toEqual([
			['line 0', 'line 1'],
			['line 2', 'line 3'],
		]);
		expect(page.lines.map(({ id }) => id)).toEqual([0, 1, 2, 3]);
		expect(page.lines[2].words?.[0].bbox).toEqual({ x: 1500, y: 300, w: 80, h: 30 });
		expect(page.reads?.map(({ id, groupIds }) => [id, groupIds])).toEqual([
			['read-1', ['group-1']],
			['read-2', ['group-2']],
		]);
		expect(page.groups.map(({ readId }) => readId)).toEqual(['read-1', 'read-2']);
	});

	it('leaves behind what stands outside of a crop, and counts it', () => {
		const crop = partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.5, h: 0.15 } }, scan);
		const from = [{ ...lines(), part: whole }];
		const pages = moveText(from, crop);
		expect(pages.map(texts)).toEqual([[['line 0']]]);
		expect(linesOutside(from, crop)).toBe(3);
	});

	it('turns everything with the page', () => {
		const looked = { spot: [64, 16] as [number, number], at: new Float32Array([100, 50, 0.5]) };
		const words = [
			{ text: 'ord', bbox: { x: 100, y: 10, w: 80, h: 30 }, looked },
			{ text: 'utan', bbox: { x: 0, y: 0, w: 0, h: 0 } },
		];
		const polygon = [
			{ x: 100, y: 10 },
			{ x: 500, y: 10 },
			{ x: 500, y: 50 },
		];
		const from = line(0, 100, 10);
		const page = reading(
			[group('group-1', [0])],
			[{ ...from, bbox: { ...from.bbox, polygon, baseline: polygon.slice(0, 2) }, words }],
		);
		const pages = moveText([{ ...page, part: whole }], [wholeOf(scan, 90)]);
		const [moved] = pages[0].lines;
		expect(moved.bbox).toMatchObject({ x: 950, y: 100, w: 40, h: 400 });
		expect(moved.bbox.polygon?.[0]).toEqual({ x: 990, y: 100 });
		expect(moved.bbox.baseline).toEqual(moved.bbox.polygon?.slice(0, 2));
		expect(moved.words?.[0].bbox).toEqual({ x: 960, y: 100, w: 30, h: 80 });
		expect(moved.words?.[0].looked).toEqual({
			spot: [16, 64],
			at: new Float32Array([950, 100, 0.5]),
		});
		expect(moved.words?.[1].bbox.w).toBe(0);
	});

	it('numbers a block anew that has the page reader’s own name, and keeps a person’s', () => {
		const named = (id: string, name: string, x: number) =>
			group(id, [], { name, blockClass: 'Text', rect: { x, y: 0, w: 100, h: 100 } });
		const groups = [named('group-1', 'Text 1', 0), named('group-2', 'Text 2', 1100)];
		groups.push(named('group-3', 'Vittnen', 1300));
		const [left, right] = moveText([{ ...reading(groups, []), part: whole }], halves);
		expect(left.groups.map(({ name }) => name)).toEqual(['Text 1']);
		expect(right.groups.map(({ name }) => name)).toEqual(['Text 1', 'Vittnen']);
	});

	it('takes a picture along, which has no lines', () => {
		const picture = group('group-1', [], { rect: { x: 1100, y: 0, w: 100, h: 100 } });
		const pages = moveText([{ ...reading([picture], []), part: whole }], halves);
		expect(pages.map(({ groups }) => groups.length)).toEqual([0, 1]);
	});
});
