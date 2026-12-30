/** How pages are shown, as this browser keeps it between visits. */
import { marksFrom, type KeptMarks } from '@ra-atr/page-viewer/light';
import { keep, recallJson } from '#lib/kept.ts';

export interface KeptLook extends KeptMarks {
	/** Whether the text's filter stands open. */
	filter: boolean;
	/** Whether the kinds of tag stand open. */
	tags: boolean;
	/** Whether the gallery's filter stands open. */
	galleryFilter: boolean;
	/** Whether the filter of the search through all volumes stands open. */
	searchFilter: boolean;
	/** How many scans stand side by side in the gallery; null: the app chooses. */
	columns: number | null;
	/** Whether the gallery's pictures have the regions on them. */
	sketch: boolean;
}

const KEY = 'ra-atr-marks';

/** What was kept, with what the app starts with in the place of all that is missing or not known. */
export function readLook(kept: unknown): KeptLook {
	const from: Record<string, unknown> = Object(kept);
	return {
		...marksFrom(from),
		filter: from.filter === true,
		tags: from.tags === true,
		galleryFilter: from.galleryFilter === true,
		searchFilter: from.searchFilter !== false,
		columns:
			Number.isInteger(from.columns) && Number(from.columns) > 0 ? Number(from.columns) : null,
		sketch: from.sketch !== false,
	};
}

export const keptLook = {
	read: (): KeptLook => readLook(recallJson(KEY)),
	write: ({ look, ...rest }: KeptLook): void => keep(KEY, JSON.stringify({ ...rest, ...look })),
};
