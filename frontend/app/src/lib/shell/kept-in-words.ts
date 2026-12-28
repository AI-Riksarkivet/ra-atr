/** Where what was read is kept: in this browser, and on the app's server for the archive's volumes where it has one. */
import type { StatusMarkTone } from '@ui-kit/core/status-mark';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { serverCopy } from '#lib/library/server-copy.svelte.ts';

export interface Kept {
	/** `success` where all of it is kept, and there is nothing to look after. */
	readonly tone: StatusMarkTone;
	readonly words: string;
	readonly why?: string;
	/** So many of the volume's files are missing. */
	readonly lost?: number;
}

export function keptInWords(volume: Volume): Kept {
	if (!library.keeps) {
		const why = t(library.outdated ? 'windows.outdated' : 'kept.nowhere.why');
		return { tone: 'warning', words: t('kept.nowhere'), why };
	}
	if (library.isCopying) return { tone: 'accent', words: t('kept.saving') };
	const lost = library.lostOf(volume).length + library.missingOf(volume).length;
	if (lost > 0) return { tone: 'warning', words: amountOf('kept.without', lost), lost };
	if (!serverCopy.on || volume.kind !== 'archive') {
		const words = t('kept.here');
		return { tone: 'success', words, ...(library.mayBeCleared && { why: t('kept.here.why') }) };
	}
	if (serverCopy.error)
		return { tone: 'destructive', words: t('kept.notThere'), why: serverCopy.error };
	if (serverCopy.saving) return { tone: 'accent', words: t('kept.saving') };
	// The server's format has no place for the page reader's blocks (server-copy.svelte.ts).
	if (volume.pages.some((page) => page.groups.some(({ reader }) => reader)))
		return { tone: 'success', words: t('kept.hereOnly'), why: t('kept.hereOnly.why') };
	return { tone: 'success', words: t('kept.there') };
}
