import { describe, expect, it } from 'vitest';
import { arrangementOf, partsOf, turnedOnce, type Arrangement } from './arrangement.ts';
import type { Turn } from './part.ts';

const scan = { width: 6000, height: 5000 };

describe('partsOf', () => {
	it('makes nothing of a scan that stays as it is', () => {
		expect(partsOf({ as: 'whole', turn: 0 }, scan)).toEqual([]);
	});
	it('cuts an opening into a left and a right page', () => {
		expect(partsOf({ as: 'pages', turn: 0, at: 0.52 }, scan)).toEqual([
			{ rect: { x: 0, y: 0, w: 3120, h: 5000 }, turn: 0, scan, side: 'left' },
			{ rect: { x: 3120, y: 0, w: 2880, h: 5000 }, turn: 0, scan, side: 'right' },
		]);
	});
	it('cuts an opening that lies on its side across the scan', () => {
		// Turned clockwise, what is at the bottom comes to the left.
		expect(partsOf({ as: 'pages', turn: 90, at: 0.4 }, scan).map(({ rect }) => rect)).toEqual([
			{ x: 0, y: 3000, w: 6000, h: 2000 },
			{ x: 0, y: 0, w: 6000, h: 3000 },
		]);
	});
	it('crops to whole pixels', () => {
		const to = { x: 0.1, y: 0.2, w: 0.33333, h: 0.5 };
		expect(partsOf({ as: 'crop', turn: 0, to }, scan)[0]!.rect).toEqual({
			x: 600,
			y: 1000,
			w: 2000,
			h: 2500,
		});
	});
});

describe('arrangementOf', () => {
	const ways: Arrangement[] = ([0, 90, 180, 270] satisfies Turn[]).flatMap(
		(turn): Arrangement[] => [
			{ as: 'whole', turn },
			{ as: 'pages', turn, at: 0.4 },
			{ as: 'pages', turn, at: 0.6, further: [90, 0] },
			{ as: 'crop', turn, to: { x: 0.25, y: 0.5, w: 0.5, h: 0.25 } },
		],
	);
	it.each(ways)('knows $as at $turn degrees again', (how) => {
		expect(arrangementOf(partsOf(how, scan))).toEqual(how);
	});
});

describe('turnedOnce', () => {
	it('keeps the same part of the scan in a frame that turns along', () => {
		const how: Arrangement = { as: 'crop', turn: 0, to: { x: 0.25, y: 0.5, w: 0.5, h: 0.25 } };
		const { rect } = partsOf(how, scan)[0]!;
		const turned = turnedOnce(how, true);
		expect(turned).toMatchObject({ turn: 90, to: { x: 0.25, y: 0.25, w: 0.25, h: 0.5 } });
		expect(partsOf(turned, scan)[0]!.rect).toEqual(rect);
		expect(turnedOnce(turned, false)).toEqual(how);
		const upsideDown = turnedOnce(turned, true);
		expect(partsOf(upsideDown, scan)).toMatchObject([{ rect, turn: 180 }]);
	});
	it('cuts through the middle again', () => {
		expect(turnedOnce({ as: 'pages', turn: 270, at: 0.4, further: [90, 0] }, true)).toEqual({
			as: 'pages',
			turn: 0,
			at: 0.5,
		});
	});
});
