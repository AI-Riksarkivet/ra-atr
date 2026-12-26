import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notePace, paceOf } from './pace.ts';

const kept = new Map<string, string>();
beforeEach(() => {
	kept.clear();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
	});
});
afterEach(() => vi.unstubAllGlobals());

it('a page takes with each model what it has taken before', () => {
	expect(paceOf('page-reader', 'card')).toBeNull();
	notePace('page-reader', 'card', 3000);
	notePace('tridis', 'processor', 300_000);
	expect([paceOf('page-reader', 'card'), paceOf('tridis', 'processor')]).toEqual([3000, 300_000]);
	expect(paceOf('print-reader', 'card')).toBeNull();
	// Without the card it takes much longer.
	expect(paceOf('page-reader', 'processor')).toBeNull();
});

it('and the last ones count for more, so that it follows', () => {
	notePace('page-reader', 'card', 3000);
	notePace('page-reader', 'card', 4000);
	expect(paceOf('page-reader', 'card')).toBe(3300);
	for (let i = 0; i < 20; i++) notePace('page-reader', 'card', 10_000);
	expect(paceOf('page-reader', 'card')).toBeGreaterThan(9900);
});

it('what is kept under that name and is no such time is passed over', () => {
	for (const text of ['{"page-reader on card":"soon"}', '[]', '7', '{']) {
		kept.set('ra-atr-pace', text);
		expect(paceOf('page-reader', 'card')).toBeNull();
	}
	notePace('page-reader', 'card', 2000);
	expect(paceOf('page-reader', 'card')).toBe(2000);
});
