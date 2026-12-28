import { expect, it } from 'vitest';
import type { Volume } from '#lib/library/library.svelte.ts';
import { galleryOf } from './gallery-state.svelte.ts';

const volume = (): Volume => ({ id: 'R1', title: '', kind: 'files', addedAt: 0, pages: [] });

const half = (side: 'left' | 'right') => ({
	rect: { x: 0, y: 0, w: 1, h: 1 },
	turn: 0 as const,
	scan: { width: 2, height: 1 },
	side,
});

it('a scan that is cut after it was picked is picked with both of its pages', () => {
	const gallery = galleryOf(volume());
	gallery.pick([{ id: '1' }, { id: '2' }]);
	gallery.wasCut({ id: '2' }, { id: '2-right' });
	expect([...gallery.picked]).toEqual(['1', '2', '2-right']);
	// Once: afterwards each of them is picked by itself.
	gallery.letGo([{ id: '2-right' }]);
	gallery.wasCut({ id: '2' }, { id: '2-right' });
	expect([...gallery.picked]).toEqual(['1', '2']);
	gallery.letGo();
	expect([...gallery.picked]).toEqual([]);
});

it('one page of an opening is picked alone, and a scan that was let go of not at all', () => {
	const gallery = galleryOf(volume());
	gallery.pick([{ id: '1', part: half('left') }, { id: '2' }]);
	gallery.letGo([{ id: '2' }]);
	for (const id of ['1', '2']) gallery.wasCut({ id }, { id: `${id}-right` });
	expect([...gallery.picked]).toEqual(['1']);
});

it('pages that are picked stay so while a search or a filter hides them, and it knows how many they are', () => {
	const gallery = galleryOf(volume());
	const pages = ['1', '2', '3', '4'].map((id) => ({ id }));
	gallery.pick(pages.slice(0, 3));
	expect(gallery.pickedOf(pages).map(({ id }) => id)).toEqual(['1', '2', '3']);
	expect(gallery.hidden(pages, pages)).toBe(0);
	expect(gallery.hidden(pages, pages.slice(2))).toBe(2);
	expect(gallery.hidden(pages, [])).toBe(3);
	// One that was picked and is not in the volume any more is nowhere.
	expect(gallery.hidden(pages.slice(1), [])).toBe(2);
});

it('a volume’s gallery is as it was left, until all is shown again; one that is opened again is new', () => {
	const mine = volume();
	const gallery = galleryOf(mine);
	gallery.show = ['read'];
	gallery.query = 'Anders';
	gallery.kinds = ['table'];
	gallery.ranges = { ...gallery.ranges, length: { from: 10, to: null } };
	expect(galleryOf(mine)).toBe(gallery);
	const fresh = galleryOf(volume());
	expect(fresh).not.toBe(gallery);
	gallery.showAll();
	for (const what of ['show', 'query', 'kinds', 'ranges'] as const)
		expect(gallery[what], what).toEqual(fresh[what]);
});
