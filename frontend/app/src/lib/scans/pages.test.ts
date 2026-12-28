import { describe, expect, it } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { Finding } from '@ra-atr/reading';
import {
	byScan,
	faceOf,
	numberOf,
	pageCalled,
	shapeOf,
	sharesOf,
	tellShape,
	usualShape,
} from './pages.ts';

const scan = { width: 200, height: 100 };
const [left, right] = partsOf({ as: 'pages', turn: 0, at: 0.5 }, scan);
const [cropped] = partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.4, h: 1 } }, scan);

describe('pages as people speak of them', () => {
	it('says which side of an opening a page is', () => {
		expect(numberOf({ pageNumber: 7 })).toBe('7');
		expect(numberOf({ pageNumber: 7, part: left })).toBe('7 left');
		expect(numberOf({ pageNumber: 7, part: right })).toBe('7 right');
	});

	it('keeps the two pages of an opening together, also where one is filtered out', () => {
		const pages = [1, 2, 2, 3].map((pageNumber, i) => ({ pageNumber, i }));
		const shape = (cells: { i: number }[][]) => cells.map((cell) => cell.map(({ i }) => i));
		expect(shape(byScan(pages))).toEqual([[0], [1, 2], [3]]);
		expect(shape(byScan(pages.toSpliced(1, 1)))).toEqual([[0], [2], [3]]);
		expect(byScan([])).toEqual([]);
	});
});

const finding = (kind: Finding['kind']): Finding => ({ kind, opening: 0, fold: 0.5, turns: [0] });

describe('the pages a volume is known by', () => {
	const cover = { id: 'cover', finding: finding('card') };
	const pages: { id: string; finding?: Finding }[] = [
		cover,
		{ id: 'left', finding: finding('two') },
		{ id: 'right' },
	];
	const face = (of: typeof pages, count = 4) => faceOf(of, count).map(({ id }) => id);

	it('are the first ones with text', () => {
		expect(face(pages)).toEqual(['left', 'right']);
		expect(face(pages, 1)).toEqual(['left']);
	});

	it('are its covers where it has nothing else', () => {
		expect(face([cover])).toEqual(['cover']);
	});
});

describe('the page that is meant by what was typed', () => {
	const pages = [
		{ pageNumber: 1, finding: finding('one') },
		{ pageNumber: 7, part: left },
		{ pageNumber: 7, part: right },
		{ pageNumber: 71 },
		{ pageNumber: 8, finding: { ...finding('two'), opening: 0.9 } },
		{ pageNumber: 9, part: cropped, finding: { ...finding('two'), opening: 0.9 } },
	];
	const [one, sevenLeft, sevenRight, seventyOne, whole, part] = pages;

	it.each([
		['1', one],
		['71', seventyOne],
		[' 071 ', seventyOne],
		['7', sevenLeft],
		['7 left', sevenLeft],
		['7 right', sevenRight],
		['7r', sevenRight],
		['7 Ri', sevenRight],
		// Nobody has looked at this scan yet: it may be an opening.
		['71 left', seventyOne],
		['71r', seventyOne],
		// This one is known for an opening, and one page still.
		['8', whole],
		['8 right', whole],
		['9', part],
	])('%j', (typed, page) => expect(pageCalled(typed, pages)).toBe(page));

	// The last: a person has cropped that opening to one page.
	it.each(['', ' ', 'r', '0', '2', '-1', '7 x', '71 x', '8 x', '1 left', '1.5', 'one', '9 right'])(
		'is none for %j',
		(typed) => expect(pageCalled(typed, pages)).toBeUndefined(),
	);

	it('is none whose number only begins so', () => {
		expect(pageCalled('7', [one, seventyOne])).toBeUndefined();
	});
});

describe('the shape of pages', () => {
	const size = (width: number, height: number) => ({ imageSize: { width, height } });
	const turned = partsOf({ as: 'whole', turn: 90 }, scan)[0];
	const [wide, narrow] = partsOf({ as: 'pages', turn: 0, at: 0.6 }, scan);

	it('is that of what is seen of the scan, the way up that it is seen', () => {
		expect(shapeOf(size(300, 200))).toBe(1.5);
		expect(shapeOf({ part: left, ...size(300, 200) })).toBe(1);
		expect(shapeOf({ part: turned })).toBe(0.5);
		expect(shapeOf({})).toBeNull();
	});

	it('is for a volume that of most of its scans, whether they are cut or not', () => {
		const cover = [size(70, 100)];
		const opening = [size(130, 100)];
		expect(usualShape([cover, opening, opening])).toBe(1.3);
		expect(usualShape([cover, [{ part: wide }, { part: narrow }], opening])).toBe(1.3);
		expect(usualShape([cover, cover, opening])).toBe(0.7);
	});

	it('is not told by scans that nobody has seen', () => {
		const half = [{}, size(1, 1)];
		expect(usualShape([[{}], half, half, [size(130, 100)]])).toBe(1.3);
		expect(usualShape([[{}]])).toBe(1);
		expect(usualShape([])).toBe(1);
	});

	it('is known from some of them, or from all where there are few', () => {
		const seen = size(3, 4);
		expect(tellShape([seen, seen, {}])).toBe(false);
		expect(tellShape([seen, seen, seen])).toBe(true);
		const many = (n: number) => [...Array(n).fill(seen), ...Array(3000 - n).fill({})];
		expect([tellShape(many(23)), tellShape(many(24))]).toEqual([false, true]);
	});

	it('leaves room for the others where most are very long', () => {
		expect(usualShape([[size(900, 100)]])).toBe(1.6);
		expect(usualShape([[size(100, 900)]])).toBe(0.6);
	});

	it('gives the narrower of two pages less of the width, so that both are as high', () => {
		const [first, second] = sharesOf([{ part: wide }, { part: narrow }]);
		expect(first).toBe(1);
		expect(second).toBeCloseTo(0.4 / 0.6);
		expect(sharesOf([{}])).toEqual([1]);
	});
});
