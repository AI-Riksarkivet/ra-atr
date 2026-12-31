/** How a scan is made into pages: as it is, cut into the two pages of an opening, or cropped; and which way up. */
import type { Point, Rect, Size } from './page.ts';
import {
	pagePoint,
	pageRect,
	partSize,
	scanPoint,
	scanRect,
	type Part,
	type Turn,
} from './part.ts';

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
			/** How far from the left the cut ends at the bottom, where the book lies askew: it is `at` at the top then. */
			foot?: number;
			/** How far each of the two is turned beyond the scan, where one is. */
			further?: readonly [left: Turn, right: Turn];
	  }
	| {
			as: 'crop';
			/** The frame that is kept, or the one that all the corners lie in. */
			to: Rect;
			/** The corners of what is kept, where they were moved each by itself. */
			corners?: readonly Point[];
	  }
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
	const corners = how.corners?.map(({ x, y }) =>
		clockwise ? { x: 1 - y, y: x } : { x: y, y: 1 - x },
	);
	const [left, top] = clockwise ? [1 - y - h, x] : [y, 1 - x - w];
	return { as: 'crop', turn, to: { x: left, y: top, w: h, h: w }, ...(corners && { corners }) };
}

/** A crop with these corners. */
export function croppedTo(turn: Turn, corners: readonly Point[]): Arrangement {
	const [across, down] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
	const [x, y] = [Math.min(...across), Math.min(...down)];
	const to = { x, y, w: Math.max(...across) - x, h: Math.max(...down) - y };
	return { as: 'crop', turn, to, corners };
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
			const { at, foot = at, further: [left = 0, right = 0] = [] } = how;
			const [head, end] = [Math.round(at * width), Math.round(foot * width)];
			/** A page, whose outer edge is there. Where the cut is upright it needs no outline. */
			const outlined = (edge: number): Pick<Part, 'outline'> => {
				if (head === end) return {};
				const corners: Point[] = [
					{ x: head, y: 0 },
					{ x: end, y: height },
					{ x: edge, y: height },
					{ x: edge, y: 0 },
				];
				return { outline: corners.map((corner) => scanPoint(whole, corner)) };
			};
			return [
				{
					...whole,
					rect: cut(0, 0, Math.max(at, foot), 1),
					turn: turnedBy(how.turn, left),
					side: 'left',
					...outlined(0),
				},
				{
					...whole,
					rect: cut(Math.min(at, foot), 0, 1, 1),
					turn: turnedBy(how.turn, right),
					side: 'right',
					...outlined(width),
				},
			];
		}
		case 'crop': {
			const { x, y, w, h } = how.to;
			const outline = how.corners?.map(({ x, y }) =>
				scanPoint(whole, { x: Math.round(x * width), y: Math.round(y * height) }),
			);
			return [{ ...whole, rect: cut(x, y, x + w, y + h), ...(outline && { outline }) }];
		}
	}
}

/** The way that a scan has these pages. */
export function arrangementOf([first, second]: readonly Part[]): Arrangement {
	if (!first) return AS_SCANNED;
	const { scan } = first;
	if (!second) {
		const whole = wholeOf(scan, first.turn);
		const { x, y, w, h } = pageRect(whole, first.rect);
		const { width, height } = partSize(whole);
		if (w === width && h === height && !first.outline) return { as: 'whole', turn: first.turn };
		const to = { x: x / width, y: y / height, w: w / width, h: h / height };
		const corners = first.outline?.map((corner) => {
			const at = pagePoint(whole, corner);
			return { x: at.x / width, y: at.y / height };
		});
		return { as: 'crop', turn: first.turn, to, ...(corners && { corners }) };
	}
	// The left page is on the left of the scan, or where the scan's turn puts the left.
	const beside = first.rect.y === second.rect.y;
	const before = beside ? first.rect.x < second.rect.x : first.rect.y < second.rect.y;
	const turn: Turn = beside ? (before ? 0 : 180) : before ? 270 : 90;
	const whole = wholeOf(scan, turn);
	const { width } = partSize(whole);
	// An outline begins with the two ends of the cut.
	const [at, foot] = first.outline
		? first.outline.slice(0, 2).map((end) => pagePoint(whole, end).x / width)
		: [pageRect(whole, first.rect).w / width];
	const further = [turnedBy(first.turn, -turn), turnedBy(second.turn, -turn)] as const;
	return {
		as: 'pages',
		turn,
		at: at!,
		...(foot !== undefined && { foot }),
		...(further.some(Boolean) && { further }),
	};
}
