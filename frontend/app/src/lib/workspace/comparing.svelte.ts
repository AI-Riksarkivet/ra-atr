/**
 * Whether two texts of the open page are shown beside each other, and which ones: most often the one that stands on it is
 * one of them. It goes on from page to page, with the texts of the same origin on each: one that the same models have read,
 * or one that was loaded from a file as well.
 */
import { contentOf, type Content } from '#lib/library/content.ts';
import { library } from '#lib/library/library.svelte.ts';
import { plain } from '#lib/library/plain.ts';
import {
	aboutText,
	asReadOf,
	idOfWhole,
	isCorrected,
	isWorkedOnSince,
	isHere,
	originOf,
	readIn,
	textHere,
	textOn,
	type AnyText,
	type Origin,
} from '#lib/library/versions.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';

/** What was asked for: that text of that scan, and the origins of the two that were compared then. */
interface Asked {
	/** The scan's place in its volume. Two scans may each have a text of the same id. */
	of: string;
	id: string;
	origins: readonly Origin[];
	/** Of the one at the right, what the models had read. */
	isAsRead: boolean;
	/** The one at the left, where that is not what stands on the page. */
	own?: { id: string; origin: Origin; isAsRead: boolean };
}
const scanOf = ({ volumeId, pageNumber }: ImageDocument): string => `${volumeId}/${pageNumber}`;

class Comparing {
	isOn = $state(false);
	#asked = $state.raw<Asked | null>(null);
	/** All the lines are shown, also those that the two texts have alike. */
	isWhole = $state(false);
	/** The two texts have the window to themselves, with a map of the page beside them. */
	isFull = $state(false);

	/** Compare each page with the last one of its other texts. */
	start(): void {
		this.#asked = null;
		this.isOn = true;
	}

	/** Compare that text of the page with `own`, or with the one that stands on it. */
	with(page: ImageDocument, text: AnyText, own?: AnyText): void {
		this.#asked = {
			of: scanOf(page),
			id: idOfWhole(text),
			origins: [text, aboutText(page)].map(originOf),
			isAsRead: !!text.isAsRead,
			...(own &&
				!isHere(own) && {
					own: { id: idOfWhole(own), origin: originOf(own), isAsRead: !!own.isAsRead },
				}),
		};
		this.isOn = true;
	}

	/** Give the two texts the window, or their place beside the page again. */
	fill(isFull: boolean): void {
		if (isFull && !this.isOn) this.start();
		this.isFull = isFull;
	}

	end(): void {
		this.isOn = false;
		this.isFull = false;
	}

	/** All that can stand on either side: what is on the page and its other texts, each also as it was read. */
	textsOf(page: ImageDocument): AnyText[] {
		const here = textHere(page);
		return [
			here,
			...(isCorrected(page) ? [asReadOf(here)] : []),
			...library
				.versionsOf(page)
				.flatMap((version) => (isWorkedOnSince(version) ? [version, asReadOf(version)] : version)),
		];
	}

	/** The text at the right, which the other one is compared with; null where the page has no other. */
	otherOf(page: ImageDocument): AnyText | null {
		if (!this.isOn) return null;
		const versions = library.versionsOf(page);
		const { of, id, origins = [], isAsRead } = this.#asked ?? {};
		const here = textHere(page);
		if (isAsRead && isHere({ ...here, id: id! }))
			return page.groups.length > 0 ? asReadOf(here) : null;
		const own = originOf(here);
		const alike = (origin: Origin): TextVersion | undefined =>
			versions.find((version) => originOf(version) === origin);
		const found =
			(of === scanOf(page) ? versions.find((version) => version.id === id) : undefined) ??
			// Where the two have changed places since, it is the other one of them.
			origins.filter((origin) => origin !== own).flatMap((origin) => alike(origin) ?? [])[0] ??
			(origins.includes(own) ? alike(own) : undefined) ??
			versions[0];
		if (found) return isAsRead ? asReadOf(found) : found;
		// What a person has corrected can be held against what was there before.
		return isCorrected(page) ? asReadOf(here) : null;
	}

	/** The text at the left. Where the page has none of that origin it is what stands on it. */
	ownOf(page: ImageDocument): AnyText {
		const here = textHere(page);
		const { of, own } = this.#asked ?? {};
		if (!own) return here;
		const texts = [here, ...library.versionsOf(page)];
		const found =
			(own.id === here.id ? here : undefined) ??
			(of === scanOf(page) ? texts.find(({ id }) => id === own.id) : undefined) ??
			texts.find((text) => originOf(text) === own.origin) ??
			here;
		const text = own.isAsRead ? asReadOf(found) : found;
		return text.id === this.otherOf(page)?.id ? here : text;
	}
}

/** What stands in one of the page's texts, as it is on the page; null where it cannot be had any more. */
export async function contentOfText(page: ImageDocument, text: AnyText): Promise<Content | null> {
	const id = idOfWhole(text);
	const kept = isHere({ ...text, id })
		? plain(contentOf(page))
		: await library.versionText(page, { id });
	if (!kept) return null;
	const content = textOn(kept, page);
	return text.isAsRead ? readIn(content) : content;
}

export const comparing = new Comparing();
