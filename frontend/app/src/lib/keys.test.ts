// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
	EDIT_KEYS,
	EVERYWHERE,
	GALLERY_KEYS,
	KEY_GROUPS,
	keyIn,
	PAGE_KEYS,
	SEARCH_KEYS,
	TABLE_KEYS,
	TOUR_KEYS,
} from './keys.ts';

const press = (key: string, held: Partial<KeyboardEvent> = {}) =>
	({
		key,
		code: '',
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...held,
	}) as KeyboardEvent;

const TABLES = { PAGE_KEYS, SEARCH_KEYS, EDIT_KEYS, TABLE_KEYS, GALLERY_KEYS, EVERYWHERE };
/** On the open page while a person is shown round: there Escape ends that, before it does what else it is for. */
const { leave: _, ...PAGE_ON_TOUR } = PAGE_KEYS;

describe('which key was pressed', () => {
	it('is the redo where Shift is held, and the undo where it is not', () => {
		expect(keyIn(PAGE_KEYS, press('z', { ctrlKey: true }))).toBe('undo');
		expect(keyIn(PAGE_KEYS, press('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
		expect(keyIn(PAGE_KEYS, press('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
	});

	it('is the way back where Shift is held in a field, and the way on where it is not', () => {
		expect(keyIn(SEARCH_KEYS, press('Enter'))).toBe('next');
		expect(keyIn(SEARCH_KEYS, press('Enter', { shiftKey: true }))).toBe('before');
		expect(keyIn(EDIT_KEYS, press('Tab'))).toBe('next');
		expect(keyIn(EDIT_KEYS, press('Tab', { shiftKey: true }))).toBe('before');
	});

	it('is another one with Shift than without it', () => {
		expect(keyIn(PAGE_KEYS, press('t'))).toBe('take');
		expect(keyIn(PAGE_KEYS, press('T', { shiftKey: true }))).toBe('largeTable');
		expect(keyIn(TABLE_KEYS, press('Tab', { shiftKey: true }))).toBe('before');
	});

	it('picks a page in the gallery, and with Shift all from the last picked one to it', () => {
		expect(keyIn(GALLERY_KEYS, press(' '))).toBe('pick');
		expect(keyIn(GALLERY_KEYS, press(' ', { shiftKey: true }))).toBe('pickRow');
		expect(keyIn(GALLERY_KEYS, press('a', { ctrlKey: true }))).toBe('pickAll');
		expect(keyIn(GALLERY_KEYS, press('a'))).toBeUndefined();
	});

	it('chooses more cells of a table with Shift, and moves its row with Alt too', () => {
		const right = (held: Partial<KeyboardEvent>) => keyIn(TABLE_KEYS, press('ArrowRight', held));
		expect([right({}), right({ shiftKey: true })]).toEqual(['beside', 'more']);
		expect(right({ shiftKey: true, altKey: true })).toBe('moveRight');
		expect(keyIn(TABLE_KEYS, press('End', { shiftKey: true, ctrlKey: true }))).toBe('moreFar');
		expect(keyIn(TABLE_KEYS, press('PageDown', { shiftKey: true }))).toBe('moreFar');
		expect(keyIn(TABLE_KEYS, press('f', { ctrlKey: true }))).toBe('find');
	});

	it('zooms the open page from wherever the keyboard is', () => {
		const zooms = ['+', '=', '-', '0', '1'].map((key) => keyIn(PAGE_KEYS, press(key)));
		expect(zooms).toEqual(['zoomIn', 'zoomIn', 'zoomOut', 'fit', 'actualSize']);
		expect(keyIn(PAGE_KEYS, press('+', { shiftKey: true }))).toBe('zoomIn');
	});

	it('is none of the page’s where the browser has its own use of it', () => {
		for (const key of ['r', 'f', 'w', 'l', '+', '-', '0'])
			expect(keyIn(PAGE_KEYS, press(key, { ctrlKey: true }))).toBeUndefined();
	});
});

it.each(
	Object.entries({ ...TABLES, TOUR: { ...PAGE_ON_TOUR, ...EVERYWHERE, tour: TOUR_KEYS.next } }),
)('no press does two things: %s', (_name, table) => {
	const all = Object.values(table).flatMap(({ press }) => [...press]);
	expect(all).toEqual([...new Set(all)]);
});

it('every key is in the list of all keys', () => {
	const listed = KEY_GROUPS.flatMap(({ keys }) => Object.values(keys));
	for (const table of Object.values(TABLES))
		expect(listed).toEqual(expect.arrayContaining(Object.values(table)));
});
