import { describe, expect, it } from 'vitest';
import { splitBlocks } from './reader/answer';
import {
	applyBlocks,
	beginRead,
	blockLines,
	clearFailedReads,
	finishRead,
	groupsReplacedBy,
	OPEN_BLOCK_NAME,
	readerLineIds,
	removeGroups,
	rereadPlan,
} from './reader-document';
import type { ImageDocument } from './types';

const doc = (): ImageDocument => ({
	id: 'doc-1',
	name: 'page.jpg',
	imageUrl: '',
	imageData: new ArrayBuffer(0),
	lines: [],
	groups: [],
	lineCounter: 0,
	groupCounter: 0,
});

const SIZE = { width: 1000, height: 2000 };
const WHOLE = { x: 0, y: 0, w: 1000, h: 2000 };

const block = (x1: number, y1: number, text: string, x2: number, y2: number, cls: string) =>
	`<x_${x1}><y_${y1}>${text}<x_${x2}><y_${y2}><class_${cls}>`;

describe('blockLines', () => {
	it('splits on newlines and drops blank lines', () => {
		expect(blockLines(' first \n\n second\n')).toEqual(['first', 'second']);
	});
});

describe('applyBlocks', () => {
	it('makes one group a block and one line a line of its text, with the block rectangle', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = block(0.1, 0.2, 'Kära Syster\noch Svåger', 0.6, 0.3, 'Text');
		applyBlocks(d, read.id, splitBlocks(raw, { open: true }), SIZE);

		expect(d.groups).toHaveLength(1);
		const [group] = d.groups;
		expect(group).toMatchObject({
			reader: true,
			readId: read.id,
			blockClass: 'Text',
			name: 'Text 1',
			rect: { x: 100, y: 400, w: 500, h: 200 },
		});
		expect(d.lines.map((l) => l.text)).toEqual(['Kära Syster', 'och Svåger']);
		expect(d.lines.every((l) => l.complete)).toBe(true);
		expect(d.lines[0].bbox).toMatchObject({ x: 100, y: 400, w: 500, h: 200 });
		expect(group.lineIds).toEqual(d.lines.map((l) => l.id));
	});

	it('keeps line ids while a block streams, and names it only once it has closed', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks('<x_0.1><y_0.2>Kära', { open: true }), SIZE);
		expect(d.groups[0].name).toBe(OPEN_BLOCK_NAME);
		expect(d.groups[0].rect).toBeUndefined();
		expect(d.lines).toHaveLength(1);
		expect(d.lines[0].complete).toBe(false);
		const firstId = d.lines[0].id;

		applyBlocks(d, read.id, splitBlocks('<x_0.1><y_0.2>Kära Syster\noch', { open: true }), SIZE);
		expect(d.lines.map((l) => l.text)).toEqual(['Kära Syster', 'och']);
		expect(d.lines[0].id).toBe(firstId);

		const closed = block(0.1, 0.2, 'Kära Syster\noch Svåger', 0.6, 0.3, 'Title');
		applyBlocks(d, read.id, splitBlocks(closed, { open: true }), SIZE);
		expect(d.groups).toHaveLength(1);
		expect(d.groups[0].name).toBe('Title 1');
		expect(d.lines[0].id).toBe(firstId);
		expect(d.lines.every((l) => l.complete)).toBe(true);
	});

	it('does not write a closed block again, so an edit made while a later block streams is kept', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const first = block(0.1, 0.1, 'forsta', 0.5, 0.2, 'Text');
		applyBlocks(d, read.id, splitBlocks(first, { open: true }), SIZE);
		d.lines[0].text = 'första';
		applyBlocks(d, read.id, splitBlocks(`${first}<x_0.1><y_0.5>andra`, { open: true }), SIZE);
		expect(d.lines.map((l) => l.text)).toEqual(['första', 'andra']);
		expect(d.groups).toHaveLength(2);
	});

	it('places the blocks of a region read inside the region', () => {
		const d = doc();
		const read = beginRead(d, { x: 200, y: 1000, w: 400, h: 600 }, false);
		const raw = block(0.25, 0.5, 'rad', 0.75, 1, 'Text');
		applyBlocks(d, read.id, splitBlocks(raw, { open: true }), { width: 400, height: 600 });
		expect(d.groups[0].rect).toEqual({ x: 300, y: 1300, w: 200, h: 300 });
	});

	it('leaves a block the user deleted deleted', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const first = block(0.1, 0.1, 'ett', 0.5, 0.2, 'Text');
		applyBlocks(d, read.id, splitBlocks(first, { open: true }), SIZE);
		removeGroups(d, [d.groups[0].id]);
		applyBlocks(d, read.id, splitBlocks(`${first}<x_0.1><y_0.5>två`, { open: true }), SIZE);
		expect(d.lines.map((l) => l.text)).toEqual(['två']);
	});

	it('removes a line that the text no longer has', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks('<x_0.1><y_0.2>a\nb', { open: true }), SIZE);
		applyBlocks(d, read.id, splitBlocks('<x_0.1><y_0.2>a', { open: true }), SIZE);
		expect(d.lines.map((l) => l.text)).toEqual(['a']);
		expect(d.groups[0].lineIds).toEqual([d.lines[0].id]);
	});
});

describe('finishRead', () => {
	it('keeps the text of a block that never closed, as finished lines', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks('<x_0.1><y_0.2>halv', { open: true }), SIZE);
		finishRead(d, read.id, { status: 'incomplete' });
		expect(d.reads?.[0].status).toBe('incomplete');
		expect(d.lines[0]).toMatchObject({ text: 'halv', complete: true });
		expect(d.groups[0].rect).toBeUndefined();
	});
});

describe('removeGroups', () => {
	it('forgets a read whose last group is removed', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks(block(0, 0, 'x', 1, 1, 'Text')), SIZE);
		finishRead(d, read.id, { status: 'done' });
		removeGroups(d, [d.groups[0].id]);
		expect(d.reads).toEqual([]);
		expect(d.lines).toEqual([]);
	});
});

describe('a read that failed', () => {
	it('stays when another block is deleted, and goes when the user starts something new', () => {
		const d = doc();
		const ok = beginRead(d, WHOLE, true);
		applyBlocks(d, ok.id, splitBlocks(block(0, 0, 'x', 1, 1, 'Text')), SIZE);
		finishRead(d, ok.id, { status: 'done' });
		const rect = { x: 0, y: 0, w: 10, h: 10 };
		const failed = beginRead(d, rect, false);
		finishRead(d, failed.id, { status: 'error', error: 'too large', fitSide: 1280 });

		removeGroups(d, [d.groups[0].id]);
		expect(d.reads?.map((r) => r.id)).toEqual([failed.id]);
		expect(rereadPlan(d, { width: 1000, height: 2000 })).toEqual([
			{ rect, whole: false, replaces: [], maxSide: undefined },
		]);

		clearFailedReads(d);
		expect(d.reads).toEqual([]);
	});

	it('is repeated at the size the user asked for', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true, [], 1280);
		applyBlocks(d, read.id, splitBlocks(block(0, 0, 'x', 1, 1, 'Text')), SIZE);
		finishRead(d, read.id, { status: 'done', scaledTo: 1280 });
		expect(rereadPlan(d, { width: 1000, height: 2000 })[0].maxSide).toBe(1280);
	});
});

describe('rereadPlan', () => {
	const image = { width: 1000, height: 2000 };

	it('reads the whole page again when the page has no region reads', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks(block(0, 0, 'x', 1, 1, 'Text')), SIZE);
		finishRead(d, read.id, { status: 'done' });
		expect(rereadPlan(d, image)).toEqual([
			{ rect: WHOLE, whole: true, replaces: [d.groups[0].id], maxSide: undefined },
		]);
	});

	it('repeats each region read, replacing its own blocks only', () => {
		const d = doc();
		const whole = beginRead(d, WHOLE, true);
		applyBlocks(d, whole.id, splitBlocks(block(0, 0, 'x', 1, 0.1, 'Text')), SIZE);
		finishRead(d, whole.id, { status: 'done' });
		const rect = { x: 0, y: 1000, w: 500, h: 500 };
		const region = beginRead(d, rect, false);
		applyBlocks(d, region.id, splitBlocks(block(0, 0, 'y', 1, 1, 'Text')), {
			width: 500,
			height: 500,
		});
		finishRead(d, region.id, { status: 'done' });
		expect(rereadPlan(d, image)).toEqual([
			{ rect, whole: false, replaces: [d.groups[1].id], maxSide: undefined },
		]);
	});

	it('reads the rectangle of a group that no read wrote, and replaces that group', () => {
		const d = doc();
		const rect = { x: 10, y: 20, w: 300, h: 400 };
		d.groups = [{ id: 'group-7', name: 'Group 7', lineIds: [], collapsed: false, rect }];
		expect(rereadPlan(d, image)).toEqual([{ rect, whole: false, replaces: ['group-7'] }]);
	});
});

describe('groupsReplacedBy', () => {
	it('names the groups whose centre lies in the region', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = block(0, 0, 'a', 0.2, 0.1, 'Text') + block(0.5, 0.5, 'b', 0.9, 0.6, 'Text');
		applyBlocks(d, read.id, splitBlocks(raw), SIZE);
		expect(groupsReplacedBy(d, { x: 400, y: 900, w: 600, h: 400 })).toEqual([d.groups[1].id]);
	});

	it('names the block the region lies in: an opening read as one block, then its left half drawn', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks(block(0.05, 0.05, 'a', 0.95, 0.95, 'Text')), SIZE);
		expect(groupsReplacedBy(d, { x: 0, y: 0, w: 480, h: 2000 })).toEqual([d.groups[0].id]);
	});

	it('leaves a block beside the region alone', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks(block(0.6, 0.1, 'a', 0.9, 0.9, 'Text')), SIZE);
		expect(groupsReplacedBy(d, { x: 0, y: 0, w: 480, h: 2000 })).toEqual([]);
	});
});

describe('readerLineIds', () => {
	it('names the lines of reader blocks only', () => {
		const d = doc();
		d.lines = [
			{
				id: 0,
				bbox: { x: 0, y: 0, w: 1, h: 1, confidence: 1 },
				text: 'a',
				confidence: 1,
				complete: true,
			},
		];
		d.groups = [{ id: 'group-1', name: 'Group 1', lineIds: [0], collapsed: false }];
		d.lineCounter = 1;
		d.groupCounter = 1;
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, splitBlocks(block(0, 0, 'b', 1, 1, 'Text')), SIZE);
		expect([...readerLineIds(d.groups)]).toEqual([1]);
	});
});
