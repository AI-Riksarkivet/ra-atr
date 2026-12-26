import { expect, it } from 'vitest';
import { findsIn, type Line, type LineGroup } from '@ra-atr/document';
import { foundOn, pointedOutOn } from './found.ts';

const at = (x: number, w = 40) => ({ x, y: 10, w, h: 20 });
const line = (more: Partial<Line> = {}): Line => ({
	id: 0,
	bbox: { ...at(0, 200), confidence: 1 },
	text: 'Anna och Anna-Maria',
	confidence: 1,
	complete: true,
	words: [
		{ text: 'Anna', bbox: at(0) },
		{ text: 'och', bbox: at(50) },
		{ text: 'Anna-Maria', bbox: at(100) },
	],
	placed: true,
	...more,
});
const group = (reader: boolean): LineGroup => ({
	id: 'a',
	name: 'a',
	lineIds: [0],
	collapsed: false,
	reader,
});
const found = (line: Line, query: string, reader = true) => {
	const page = { groups: [group(reader)], lines: [line] };
	return foundOn(page, findsIn(page, query));
};

it('marks the words that something was found in', () => {
	expect(found(line(), 'anna')).toEqual([
		{ rect: at(0), word: { line: 0, word: 0 } },
		{ rect: at(100), word: { line: 0, word: 2 } },
	]);
	expect(found(line(), 'a och')).toHaveLength(2);
});

it('marks the line where its words have no places, if it has one itself', () => {
	const unplaced = line({ placed: false });
	expect(found(unplaced, 'och', false)).toEqual([{ rect: unplaced.bbox, word: null }]);
	expect(found(unplaced, 'och')).toEqual([]);
	const [first, ...rest] = line().words!;
	const lost = line({ words: [{ ...first!, bbox: at(0, 0) }, ...rest] });
	expect(found(lost, 'anna')).toEqual([{ rect: at(100), word: { line: 0, word: 2 } }]);
});

it('marks nothing for a line that is gone', () => {
	const page = { groups: [group(true)], lines: [line()] };
	expect(foundOn({ ...page, lines: [] }, findsIn(page, 'och'))).toEqual([]);
});

it('marks every word of a line that is pointed out, or the line', () => {
	const pointedOut = (line: Line, reader: boolean) =>
		pointedOutOn({ groups: [group(reader)], lines: [line] }, { group: 'a', line: 0 });
	expect(pointedOut(line(), true).map(({ word }) => word?.word)).toEqual([0, 1, 2]);
	const unplaced = line({ placed: false, words: undefined });
	expect(pointedOut(unplaced, false)).toEqual([{ rect: unplaced.bbox, word: null }]);
	expect(pointedOut(unplaced, true)).toEqual([]);
	expect(pointedOutOn({ groups: [group(true)], lines: [] }, { group: 'a', line: 0 })).toEqual([]);
});

it('marks a region that is pointed out by its box, or by what its lines take up', () => {
	const rect = { x: 0, y: 0, w: 300, h: 400 };
	const [drawn, plain] = [{ ...group(true), rect }, group(false)];
	const region = { group: 'a', line: null };
	const page = { groups: [drawn], lines: [line()] };
	expect(pointedOutOn(page, region)).toEqual([{ rect, word: null, isRegion: true }]);
	expect(pointedOutOn({ ...page, groups: [plain] }, region)).toMatchObject([
		{ rect: at(0, 200), isRegion: true },
	]);
	expect(pointedOutOn({ ...page, groups: [] }, region)).toEqual([]);
	expect(pointedOutOn({ groups: [plain], lines: [] }, region)).toEqual([]);
});
