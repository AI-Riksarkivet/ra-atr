// @vitest-environment node
import { expect, it } from 'vitest';
import type { Volume } from '#lib/library/library.svelte.ts';
import { galleryOf } from './gallery-state.svelte.ts';
import { isWithin, leaveGallery, roundOf } from './round.ts';

type Page = Volume['pages'][number];
const page = (number: number, side?: 'left' | 'right') =>
	({
		id: `R1/${number}${side === 'right' ? '-right' : ''}`,
		volumeId: 'R1',
		pageNumber: number,
		...(side && { part: { side } }),
	}) as Page;
const volumeOf = (...pages: Page[]) => ({ id: 'R1', pages }) as Volume;
const idsOf = (pages: readonly Page[] | null) => pages && pages.map(({ id }) => id);

it('goes on in the order that the gallery had, through the pages that were shown there', () => {
	const [one, two, three, four] = [1, 2, 3, 4].map((n) => page(n));
	const volume = volumeOf(one, two, three, four);
	leaveGallery(volume, [four, one, three]);
	expect(idsOf(roundOf(volume, one))).toEqual(['R1/4', 'R1/1', 'R1/3']);
	// One that was not shown there is among all the pages of the volume.
	expect(roundOf(volume, two)).toBeNull();
	// One that was removed from the volume since is left out.
	volume.pages = [one, two, four];
	expect(idsOf(roundOf(volume, one))).toEqual(['R1/4', 'R1/1']);
});

it('is none where the gallery showed all pages by their numbers, or a single one', () => {
	const volume = volumeOf(page(1), page(2), page(3));
	const [one, two, three] = volume.pages;
	leaveGallery(volume, [three, two, one]);
	expect(roundOf(volume, one)).not.toBeNull();
	leaveGallery(volume, [one, two, three]);
	expect(roundOf(volume, one)).toBeNull();
	leaveGallery(volume, [two]);
	expect(roundOf(volume, two)).toBeNull();
	leaveGallery(volume, []);
	expect(galleryOf(volume).round).toBeNull();
});

it('has both pages of a scan that was cut since, but not one that the filter had hidden', () => {
	const [left, right] = [page(3, 'left'), page(3, 'right')];
	const volume = volumeOf(page(1), page(2), page(3));
	leaveGallery(volume, [volume.pages[2], volume.pages[0]]);
	volume.pages = [volume.pages[0], volume.pages[1], left, right];
	expect(idsOf(roundOf(volume, right))).toEqual(['R1/3', 'R1/3-right', 'R1/1']);
	leaveGallery(volume, [left, volume.pages[0]]);
	expect(idsOf(roundOf(volume, left))).toEqual(['R1/3', 'R1/1']);
});

it('lasts as long as pages of the volume are open', () => {
	const volume = volumeOf(page(1));
	const to = (path: string) => ({ url: new URL(path, 'http://ra-atr.localhost') });
	expect(isWithin(volume, to('/viewer?volume=R1&page=2'))).toBe(true);
	expect(isWithin(volume, to('/viewer?volume=R1'))).toBe(false);
	expect(isWithin(volume, to('/viewer?volume=R2&page=2'))).toBe(false);
	expect(isWithin(volume, to('/search'))).toBe(false);
	expect(isWithin(volume, null)).toBe(false);
});
