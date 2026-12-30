/**
 * The pages that a person goes through one after the other. By their numbers, unless the gallery that they come from had
 * them in another order or showed only some: then as it was when they left it, whatever they correct meanwhile. A page
 * whose last unsure line was seen to would be somewhere else among them by now.
 */
import type { Volume } from '#lib/library/library.svelte.ts';
import { byScan } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';
import { galleryOf } from './gallery-state.svelte.ts';

/** The gallery is left with these pages shown, in this order. */
export function leaveGallery(volume: Volume, shown: readonly ImageDocument[]): void {
	const isAll =
		shown.length === volume.pages.length && shown.every((page, i) => page === volume.pages[i]);
	galleryOf(volume).round =
		isAll || shown.length < 2
			? null
			: new Map(shown.map(({ id, part }) => [id, { isWhole: !part?.side }]));
}

/** The gallery's pages in its order, where the open one is among them; null where it is one of the whole volume. */
export function roundOf(volume: Volume, open: ImageDocument): readonly ImageDocument[] | null {
	const { round } = galleryOf(volume);
	if (!round) return null;
	const here = new Map<string, readonly ImageDocument[]>();
	for (const scan of byScan(volume.pages)) {
		// Cut into two pages since, it is both of them.
		if (round.get(scan[0].id)?.isWhole) here.set(scan[0].id, scan);
		else for (const page of scan) here.set(page.id, [page]);
	}
	const pages = [...round.keys()].flatMap((id) => here.get(id) ?? []);
	return pages.includes(open) ? pages : null;
}

/** Whether that is another page of the volume. Whoever goes anywhere else is done with the gallery's order. */
export function isWithin(volume: Volume, to: { url: URL } | null): boolean {
	const asked = to?.url.searchParams;
	return asked?.get('volume') === volume.id && asked.has('page');
}
