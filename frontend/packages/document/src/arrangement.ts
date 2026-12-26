/** How a scan is made into pages: as it is, cut into the two pages of an opening, or cropped; and which way up. */
import type { Rect, Size } from './page.ts';
import { pageRect, partSize, scanRect, type Part, type Turn } from './part.ts';

/** Places are shares of the turned scan's width and height, so that they hold for a picture of it of any size. */
export type Arrangement = {
	/** How far the whole scan is turned clockwise. */
	turn: Turn;
} & (
	| { as: 'whole' }
	| {
			as: 'pages';
			/** How far from the left it is cut. */
			at: number;
			/** How far each of the two is turned beyond the scan, where one is. */
			further?: readonly [left: Turn, right: Turn];
	  }
	| { as: 'crop'; to: Rect }
);

export const AS_SCANNED: Arrangement = { as: 'whole', turn: 0 };

export const turnedBy = (turn: Turn, by: number): Turn =>
	((((turn + by) % 360) + 360) % 360) as Turn;

/**
 * The same with the scan turned a quarter further. A frame turns along; a cut cannot, since it goes from the top to the
 * bottom of the turned scan, and is through the middle again.
 */
export function turnedOnce(how: Arrangement, clockwise: boolean): Arrangement {
	const turn = turnedBy(how.turn, clockwise ? 90 : -90);
	if (how.as === 'pages') return { as: 'pages', turn, at: 0.5 };
	if (how.as === 'whole') return { as: 'whole', turn };
	const { x, y, w, h } = how.to;
	const [left, top] = clockwise ? [1 - y - h, x] : [y, 1 - x - w];
	return { as: 'crop', turn, to: { x: left, y: top, w: h, h: w } };
}

/** The whole scan, turned: what the shares of an arrangement are of. */
export const wholeOf = (scan: Size, turn: Turn = 0): Part => ({
	rect: { x: 0, y: 0, w: scan.width, h: scan.height },
	turn,
	scan,
});

/** Whether two pages are the same part of their scan; undefined: the scan as it is. */
export const isSamePart = (one: Part | undefined, other: Part | undefined): boolean =>
	JSON.stringify(one) === JSON.stringify(other);

/** The parts of the scan that are its pages; none where its page is the scan as it is. */
export function partsOf(how: Arrangement, scan: Size): Part[] {
	const whole = wholeOf(scan, how.turn);
	const { width, height } = partSize(whole);
	const cut = (x: number, y: number, right: number, bottom: number) => {
		const [l, t] = [Math.round(x * width), Math.round(y * height)];
		const [r, b] = [Math.round(right * width), Math.round(bottom * height)];
		return scanRect(whole, { x: l, y: t, w: r - l, h: b - t });
	};
	switch (how.as) {
		case 'whole':
			return how.turn === 0 ? [] : [whole];
		case 'pages': {
			const [left = 0, right = 0] = how.further ?? [];
			return [
				{ ...whole, rect: cut(0, 0, how.at, 1), turn: turnedBy(how.turn, left), side: 'left' },
				{ ...whole, rect: cut(how.at, 0, 1, 1), turn: turnedBy(how.turn, right), side: 'right' },
			];
		}
		case 'crop': {
			const { x, y, w, h } = how.to;
			return [{ ...whole, rect: cut(x, y, x + w, y + h) }];
		}
	}
}

/** The way that a scan has these pages. */
export function arrangementOf([first, second]: readonly Part[]): Arrangement {
	if (!first) return AS_SCANNED;
	const { scan } = first;
	if (!second) {
		const { x, y, w, h } = pageRect(wholeOf(scan, first.turn), first.rect);
		const { width, height } = partSize(wholeOf(scan, first.turn));
		if (w === width && h === height) return { as: 'whole', turn: first.turn };
		const to = { x: x / width, y: y / height, w: w / width, h: h / height };
		return { as: 'crop', turn: first.turn, to };
	}
	// The left page is on the left of the scan, or where the scan's turn puts the left.
	const beside = first.rect.y === second.rect.y;
	const before = beside ? first.rect.x < second.rect.x : first.rect.y < second.rect.y;
	const turn: Turn = beside ? (before ? 0 : 180) : before ? 270 : 90;
	const at = pageRect(wholeOf(scan, turn), first.rect).w / partSize(wholeOf(scan, turn)).width;
	const further = [turnedBy(first.turn, -turn), turnedBy(second.turn, -turn)] as const;
	return { as: 'pages', turn, at, ...(further.some(Boolean) && { further }) };
}
