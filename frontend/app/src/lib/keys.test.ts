// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
	EDIT_KEYS,
	EVERYWHERE,
	KEY_GROUPS,
	keyIn,
	PAGE_KEYS,
	SEARCH_KEYS,
	TABLE_KEYS,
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

const TABLES = { PAGE_KEYS, SEARCH_KEYS, EDIT_KEYS, TABLE_KEYS, EVERYWHERE };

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

	it('is none of the page’s where the browser has its own use of it', () => {
		for (const key of ['r', 'f', 'w', 'l'])
			expect(keyIn(PAGE_KEYS, press(key, { ctrlKey: true }))).toBeUndefined();
	});
});

it.each(Object.entries(TABLES))('no press does two things: %s', (_, table) => {
	const all = Object.values(table).flatMap(({ press }) => [...press]);
	expect(all).toEqual([...new Set(all)]);
});

it('every key is in the list of all keys', () => {
	const listed = KEY_GROUPS.flatMap(({ keys }) => Object.values(keys));
	for (const table of Object.values(TABLES))
		expect(listed).toEqual(expect.arrayContaining(Object.values(table)));
});
