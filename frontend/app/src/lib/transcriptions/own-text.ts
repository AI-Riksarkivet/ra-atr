/**
 * The text that a PDF holds already, as one that another program has made searchable. It is taken after the volume was
 * opened, a few pages at a time, and nobody waits for it: a page of it takes some thousandths of a second, where drawing
 * one takes a tenth. So all of it is soon there to be searched, also on pages that nobody has looked at.
 */
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { note } from '#lib/log/note.ts';
import { opened } from '#lib/opened.ts';
import { PagesError } from '#lib/paged-files/error.ts';
import { byScan } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { ScanText } from './match.ts';
import { takeTexts, type VolumeScan } from './take.ts';

/** So many pages at a time: the window goes on in between. */
const AT_A_TIME = 8;

type Match = { scan: Pick<VolumeScan, 'page'>; texts: ScanText[][] };

/** The scans whose file was not asked yet, by their first pages; the one that is open comes first. */
function leftIn({ kind, pages }: Volume): ImageDocument[] {
	// Those of an archive come over the network, each when it is wanted: `archive-text.svelte.ts`.
	if (kind === 'archive') return [];
	const left = byScan(pages).flatMap(([first]) => (first.mayHoldText ? first : []));
	const isOpen = ({ volumeId, pageNumber }: ImageDocument) =>
		opened.page?.volumeId === volumeId && opened.page.pageNumber === pageNumber;
	return [...left.filter(isOpen), ...left.filter((page) => !isOpen(page))];
}

/** The file of a page's scan, by the first page that it holds. */
const fileOf = ({ documents = [] }: Volume, { pageNumber }: ImageDocument): number =>
	documents.find(({ first, pages }) => first <= pageNumber && pageNumber < first + pages)?.first ??
	pageNumber;

async function take(volume: Volume): Promise<number> {
	const isHere = () => library.volume(volume.id) === volume;
	/** Files that cannot be had now. They are asked at the next visit, when they may be there again. */
	const gone = new Set<number>();
	const isGone = (page: ImageDocument) => gone.has(fileOf(volume, page));
	let count = 0;
	for (;;) {
		const pages = isHere()
			? leftIn(volume)
					.filter((page) => !isGone(page))
					.slice(0, AT_A_TIME)
			: [];
		if (pages.length === 0) return count;
		const found: Match[] = [];
		for (const page of pages) {
			if (isGone(page)) continue;
			try {
				const own = await library.ownText(page);
				if (own)
					found.push({ scan: { page }, texts: [[{ ...own.text, file: own.file, folder: '' }]] });
			} catch (error) {
				if (!isHere()) return count;
				note('warning', 'files.open', 'The text in a PDF could not be read', { error });
				if (error instanceof PagesError) gone.add(fileOf(volume, page));
			}
			if (!isHere()) return count;
		}
		const { texts, versions } = await takeTexts(found, { isChange: false });
		count += new Set([...texts, ...versions].map(({ pageNumber }) => pageNumber)).size;
		for (const page of pages) {
			if (isGone(page)) continue;
			page.mayHoldText = undefined;
			library.keep(page);
		}
	}
}

/** Have the texts of a volume's PDFs on their pages, and say of how many scans there was one. */
export async function takeOwnTexts(volume: Volume): Promise<number> {
	if (leftIn(volume).length === 0) return 0;
	if (!navigator.locks) return take(volume);
	// Another window that was opened with this one takes them for both.
	return navigator.locks.request(`ra-atr-own-text ${volume.id}`, { ifAvailable: true }, (lock) =>
		lock ? take(volume) : 0,
	);
}
