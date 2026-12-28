import { t } from '#lib/i18n.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { failureOn } from './page-status.ts';

/**
 * Why a page could not be read, in one line; '' where nothing came in the way. What the app has no words for is said in
 * the program's own.
 */
export function failureInWords(page: Pick<ImageDocument, 'failure' | 'reads'>): string {
	const { trouble, detail = '' } = failureOn(page) ?? {};
	return trouble ? t(`trouble.${trouble}`) : detail;
}
