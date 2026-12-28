import { reading } from '#lib/engine/reading.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** What a person can do with a scan: cut it into two pages, crop it, or turn it. */
export type Step = 'pages' | 'crop' | 'turn';

/** Whether the page's scan can be cut and cropped now: not while it is read, nor before its size is known. */
export const isArrangeable = (page: ImageDocument): boolean =>
	!!page.imageSize && !library.pagesBeside(page).some((each) => reading.pages.includes(each));
