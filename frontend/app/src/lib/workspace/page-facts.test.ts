import { expect, it, vi } from 'vitest';
import type { ImageDocument, Line } from '#lib/types.ts';

const { engine, state } = vi.hoisted(() => ({
	engine: { phase: 'ready' },
	state: { result: null as string | null },
}));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading: { resultOf: () => state.result } }));

const { PageFacts } = await import('./page-facts.svelte.ts');

it('a page in hand has no result yet, and counts as not read while its server is away', () => {
	const page = { pageNumber: 1, groups: [], lines: [] } as unknown as ImageDocument;
	expect(new PageFacts(page).result).toBeNull();
	engine.phase = 'away';
	const facts = new PageFacts(page);
	expect([facts.result, facts.length]).toEqual(['unread', null]);
});

it('a page says that a table on it went wrong where the page itself does, once it is read', () => {
	const lines = ['a\tb\tc', 'd\te', 'f\tg\th'].map(
		(text, id) => ({ id, text, bbox: { x: 0, y: 0, w: 9, h: 9 } }) as unknown as Line,
	);
	const groups = [{ id: 'g', name: '', lineIds: [0, 1, 2], collapsed: false }];
	const page = { pageNumber: 1, groups, lines } as unknown as ImageDocument;
	const doubt = (more: Partial<ImageDocument> = {}) =>
		new PageFacts({ ...page, ...more }).doubtfulTable;
	state.result = 'read';
	expect(doubt()).toMatchObject({ least: 2, most: 3 });
	const isRight = lines.map((line) => ({ ...line, checked: true }));
	expect(doubt({ lines: isRight })).toBeNull();
	expect(doubt({ made: { at: 1, file: 'facit.xml' } })).toBeNull();
	state.result = null;
	expect(doubt()).toBeNull();
});

it('a page is found by the title and the reference code of its picture, and by no number in the code', () => {
	const about = { title: 'Brev från Växjö 1882', reference: 'SE/RA/310187/1' };
	const page = { pageNumber: 7, groups: [], lines: [], about } as unknown as ImageDocument;
	const facts = new PageFacts(page);
	const words = ['växjö', '1882', 'ra/310187', '310187', '1', 'Lund'];
	expect(words.filter((each) => facts.isCalled(each))).toEqual(['växjö', '1882', 'ra/310187', '1']);
	expect(new PageFacts({ ...page, about: undefined }).isCalled('Brev')).toBe(false);
});
