/** What a person hears at the end of a reading that they do not have before them. */
import { amountOf } from '#lib/amounts.ts';
import type { PageResult } from '#lib/engine/page-status.ts';
import type { Setback } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';

export interface EndedPage {
	number: number | string;
	result: PageResult;
	/** It was to be read again, and has its former text still. */
	setback?: Setback['why'];
}

export interface Ending {
	/** All of it came to something, some of it, or nothing. */
	kind: 'success' | 'warning' | 'error';
	title: string;
	description?: string;
}

export function endingOf(pages: readonly EndedPage[]): Ending {
	const [{ number: n, result, setback }] = pages;
	if (pages.length === 1) {
		if (setback)
			return {
				kind: 'warning',
				title: t('ended.page.kept', { n }),
				description: t(`setback.${setback}`),
			};
		if (result === 'failed') return { kind: 'error', title: t('ended.page.failed', { n }) };
		if (result === 'partly') return { kind: 'warning', title: t('ended.page.partly', { n }) };
		return { kind: 'success', title: t('ended.page', { n }) };
	}
	const { length: kept } = pages.filter(({ setback }) => setback);
	const count = (wanted: PageResult) =>
		pages.filter(({ result, setback }) => !setback && result === wanted).length;
	const [failed, partly] = [count('failed'), count('partly')];
	const read = pages.length - kept - failed;
	const [title, ...others] = [
		read > 0 && amountOf('ended', read),
		partly > 0 && amountOf('ended.partly', partly),
		failed > 0 && amountOf('ended.failed', failed),
		kept > 0 && amountOf('ended.kept', kept),
	].filter((text) => text !== false);
	return {
		kind:
			read === 0 && kept === 0 ? 'error' : others.length > 0 || read === 0 ? 'warning' : 'success',
		title,
		...(others.length > 0 && { description: others.join('. ') }),
	};
}
