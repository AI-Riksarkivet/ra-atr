/** The pictures on a volume's pages: which there are, and each cut out of its scan. */
import { captionAt, classKey, isShownAsPicture } from '@ra-atr/document';
import type { ImageDocument, LineGroup, Rect } from '#lib/types.ts';
import { linePictures } from './pdf-pages.ts';

export interface VolumePicture {
	/** Its own among all of the volume's. */
	id: string;
	page: ImageDocument;
	group: LineGroup;
	rect: Rect;
	/** `classKey`. */
	kind: string;
}

/** What is made of a picture is made of this: another part of the scan is another picture. */
export const keyOf = ({ id, page, rect }: VolumePicture): string =>
	JSON.stringify([id, rect, page.part]);

/** What stands below it on the page, or above it; '' for nothing. */
export function captionOf({ page: { groups, lines }, group }: VolumePicture): string {
	const at = groups.findIndex(({ id }) => id === group.id);
	const kinds = groups.map(({ blockClass }) => blockClass);
	const caption = groups[captionAt(kinds, at)];
	if (!caption) return '';
	const texts = new Map(lines.map(({ id, text }) => [id, text]));
	return caption.lineIds.flatMap((id) => texts.get(id)?.trim() || []).join(' ');
}

export const hasPictures = ({ groups }: ImageDocument): boolean =>
	groups.some(({ rect, blockClass }) => rect && isShownAsPicture(blockClass));

/** Null where the region is no picture. */
export function pictureOn(page: ImageDocument, group: LineGroup): VolumePicture | null {
	const { rect } = group;
	const kind = classKey(group.blockClass);
	if (!rect || rect.w <= 0 || rect.h <= 0 || !isShownAsPicture(kind)) return null;
	return { id: `${page.id}/${group.id}`, page, group, rect, kind };
}

/** In the order of the pages, and on each in the order of its text. */
export const picturesOf = (pages: readonly ImageDocument[]): VolumePicture[] =>
	pages.flatMap((page) => page.groups.flatMap((group) => pictureOn(page, group) ?? []));

/** How many there are of each kind. */
export function kindsAmong(pictures: readonly VolumePicture[]): Map<string, number> {
	const found = new Map<string, number>();
	for (const { kind } of pictures) found.set(kind, (found.get(kind) ?? 0) + 1);
	return found;
}

/** As large as a tile shows them on a sharp screen. */
const SIDE = 640;

/**
 * Cuts them out, one page's at a time: a whole scan is opened for that. What was asked for last is what the person looks
 * at now, and comes first.
 */
export class Cuts {
	readonly #cut: typeof linePictures;
	readonly #done = new Map<string, Promise<Blob | null>>();
	readonly #waiting: (() => Promise<void>)[] = [];
	#isBusy = false;

	constructor(cut = linePictures) {
		this.#cut = cut;
	}

	/** Null where the scan cannot be had. */
	of(picture: VolumePicture): Promise<Blob | null> {
		const { page, rect } = picture;
		const key = keyOf(picture);
		const known = this.#done.get(key);
		if (known) return known;
		const cut = new Promise<Blob | null>((resolve) => {
			this.#waiting.push(async () => {
				const pictures = await this.#cut(page, [rect], { most: SIDE, quality: 0.85 }).catch(
					() => null,
				);
				// It may be had later, when its archive answers again.
				if (!pictures) this.#done.delete(key);
				resolve(pictures?.[0] ?? null);
			});
		});
		this.#done.set(key, cut);
		void this.#go();
		return cut;
	}

	async #go(): Promise<void> {
		if (this.#isBusy) return;
		this.#isBusy = true;
		// oxlint-disable-next-line no-await-in-loop -- one scan in memory at a time
		for (let next; (next = this.#waiting.pop());) await next();
		this.#isBusy = false;
	}
}
