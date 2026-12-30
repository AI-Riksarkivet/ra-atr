/** Asks for the transcription of a page. */
import { toast } from '@ui-kit/core/toast';
import { askForFiles } from '#lib/computer.ts';
import { t } from '#lib/i18n.svelte.ts';
import { ZIP_FILE } from '#lib/library/zip-files.ts';
import { whyFailed } from '#lib/start/open.ts';
import type { ImageDocument } from '#lib/types.ts';
import { sortOut, type SortedOut } from '#lib/ui/drop-zone/index.ts';
import { importFiles } from './import.ts';
import { TEXT_FILES } from './take.ts';

/** What can be chosen where a transcription is asked for: one, or several in a ZIP. */
export const IMPORTED = `${TEXT_FILES},${ZIP_FILE}`;

/** Why nothing of what was chosen is a transcription. */
export function whyNoText({ refused: [first], folder = '' }: SortedOut): string {
	return first ? t('import.refused', { name: first.name }) : t('import.empty', { folder });
}

/** Have the person choose the page's transcription, or those of several pages of its volume, and import it. */
export async function askForText(page: ImageDocument): Promise<void> {
	try {
		const chosen = await askForFiles(IMPORTED, t('import.filter'));
		if (!chosen) return;
		const sorted = sortOut(chosen, IMPORTED);
		if (sorted.files.length > 0) await importFiles(sorted, page);
		else toast.warning(whyNoText(sorted));
	} catch (why) {
		toast.warning(whyFailed(why));
	}
}
