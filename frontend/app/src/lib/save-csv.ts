/** A table as a file for a spreadsheet. */
import { fileName } from '@ra-atr/document';
import { toast } from '@ui-kit/core/toast';
import { saveFile } from '#lib/computer.ts';
import { t } from '#lib/i18n.svelte.ts';
import { atWork } from '#lib/shell/at-work.svelte.ts';

/** Rejects where the computer does not take the file, once the person has been told. */
export async function saveCsv(name: string, csv: string): Promise<void> {
	const bytes = new TextEncoder().encode(csv);
	try {
		await atWork.writing(() =>
			saveFile({ name: `${fileName(name)}.csv`, type: 'text/csv', bytes }),
		);
	} catch (error) {
		toast.error(t('file.notSaved'), { description: String(error) });
		throw error;
	}
}
