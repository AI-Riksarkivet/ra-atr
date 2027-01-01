/**
 * The text that Riksarkivet has already of a page that it has transcribed. A program has read it there, so that it is as
 * any other reading, and no ground truth. It is fetched for a page that is opened; for the rest of a volume, which may
 * have a thousand, when a person asks for that.
 */
import { SvelteMap } from 'svelte/reactivity';
import { ArchiveError } from '@ra-atr/reading';
import { toast } from '@ui-kit/core/toast';
import { partOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { note } from '#lib/log/note.ts';
import { byScan } from '#lib/scans/pages.ts';
import { scans } from '#lib/scans/scans.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { takeTexts } from './take.ts';

/** So many pages at a time: the archive's server is for others, too. */
const AT_A_TIME = 4;

/** It is on its way; or the archive did not answer, and is asked again when the page is opened again. */
type State = 'coming' | 'away';

class ArchiveText {
	/** By the id of a scan's first page. */
	#states = new SvelteMap<string, State>();
	/** By the id of the volume of which all are fetched. */
	#all = new SvelteMap<string, AbortController>();

	/** How it stands with the text of the page; null where there is nothing to wait for. */
	stateOf(page: ImageDocument): State | null {
		const [first = page] = library.pagesBeside(page);
		return this.#states.get(first.id) ?? null;
	}

	/** The scans whose text was not fetched yet, by their first pages. */
	leftIn({ kind, pages }: Volume): ImageDocument[] {
		if (kind !== 'archive') return [];
		return byScan(pages).flatMap(([first]) => (first.mayHoldText ? first : []));
	}

	isBringingAll({ id }: Volume): boolean {
		return this.#all.has(id);
	}

	/** Have it on the page, or among the page's other texts where that has one. Whether the archive answered. */
	async bring(page: ImageDocument): Promise<boolean> {
		const [first] = library.pagesBeside(page);
		if (!first?.mayHoldText || library.volumeOf(first)?.kind !== 'archive') return true;
		if (this.#states.get(first.id) === 'coming') return true;
		this.#states.set(first.id, 'coming');
		const isHere = () => library.page(first.id) === first;
		let isAway = false;
		try {
			const own = await library.ownText(first);
			if (own && isHere()) {
				const text = { ...own.text, file: own.file, folder: '', inArchive: true as const };
				await takeTexts([{ scan: { page: first }, texts: [[text]] }], { isChange: false });
			}
		} catch (error) {
			isAway = error instanceof ArchiveError;
			note('warning', 'files.open', 'The archive’s text of a page could not be had', { error });
		}
		if (isAway && isHere()) this.#states.set(first.id, 'away');
		else this.#states.delete(first.id);
		if (!isAway && isHere()) {
			first.mayHoldText = undefined;
			library.keep(first);
		}
		return !isAway;
	}

	/** Have it on all pages of the volume, so that they can be searched, and say how that goes. */
	async bringAll(volume: Volume): Promise<void> {
		if (this.isBringingAll(volume)) return;
		const ending = new AbortController();
		this.#all.set(volume.id, ending);
		const pages = this.leftIn(volume);
		const notice = { id: `archive-text-${volume.id}`, description: undefined, action: undefined };
		const howMany = (n: number) => partOf('pages', n, pages.length);
		let done = 0;
		let isAway = false;
		const isOver = () => isAway || ending.signal.aborted || library.volume(volume.id) !== volume;
		const say = () =>
			toast.loading(t('archive.text.coming'), {
				...notice,
				description: howMany(done),
				duration: Infinity,
				action: { label: t('read.stop'), onClick: () => this.stop(volume) },
			});
		say();
		const waiting = pages.values();
		const lane = async (): Promise<void> => {
			for (const page of waiting) {
				if (isOver()) return;
				// An opening is made into its two pages before, as it stays as it is once it has a text.
				await scans.see(page);
				if (isOver()) return;
				if (await this.bring(page)) done++;
				else isAway = true;
				if (!isOver()) say();
			}
		};
		await Promise.all(Array.from({ length: AT_A_TIME }, lane));
		this.#all.delete(volume.id);
		const end = { ...notice, description: howMany(done), duration: undefined };
		if (isAway) toast.warning(t('archive.not.texts'), end);
		else if (done === pages.length) toast.success(t('archive.text.here'), end);
		else toast(t('archive.text.stopped'), end);
	}

	stop({ id }: Volume): void {
		this.#all.get(id)?.abort();
	}
}

export const archiveText = new ArchiveText();
