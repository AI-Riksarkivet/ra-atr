/**
 * Whether the text of the open page is shown beside another one of its texts, and beside which one. It goes on from page
 * to page, with the text of the same origin on each: one that the same models have read, or one that was loaded from a
 * file as well.
 */
import { library } from '#lib/library/library.svelte.ts';
import { aboutText } from '#lib/library/versions.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';

/** What the texts have in common that are compared from page to page. */
const originOf = ({ made, models }: Pick<TextVersion, 'made' | 'models'>): string =>
	made?.file === undefined ? models.join('\n') : '\n';

/** What was asked for: that text of that scan, and the origins of the two that were compared then. */
interface Asked {
	/** The scan's place in its volume. Two scans may each have a text of the same id. */
	of: string;
	id: string;
	origins: readonly string[];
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

	/** Compare the page with that one of its other texts. */
	with(page: ImageDocument, version: TextVersion): void {
		const origins = [version, aboutText(page)].map(originOf);
		this.#asked = { of: scanOf(page), id: version.id, origins };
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

	/** The text that the page is compared with; null where it has no other. */
	otherOf(page: ImageDocument): TextVersion | null {
		if (!this.isOn) return null;
		const versions = library.versionsOf(page);
		const { of, id, origins = [] } = this.#asked ?? {};
		const own = originOf(aboutText(page));
		const alike = (origin: string): TextVersion | undefined =>
			versions.find((version) => originOf(version) === origin);
		return (
			(of === scanOf(page) ? versions.find((version) => version.id === id) : undefined) ??
			// Where the two have changed places since, it is the other one of them.
			origins.filter((origin) => origin !== own).flatMap((origin) => alike(origin) ?? [])[0] ??
			(origins.includes(own) ? alike(own) : undefined) ??
			versions[0] ??
			null
		);
	}
}

export const comparing = new Comparing();
