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
	/** What came in the way, where it could not be read. */
	why?: string;
	/** So many lines were left out, since the model had only guessed them. */
	guesses?: number;
}

export interface Ending {
	/** All of it came to something, some of it, or nothing. */
	kind: 'success' | 'warning' | 'error';
	title: string;
	description?: string;
}

/** What came in the way of all that failed; undefined where that was not the same for each. */
function whyOf(pages: readonly EndedPage[]): string | undefined {
	const whys = new Set(pages.flatMap(({ result, why }) => (result === 'failed' ? [why] : [])));
	return whys.size === 1 ? [...whys][0] : undefined;
}

/** That the app left lines out by itself; undefined for none. */
export const guessesInWords = (n: number): string | undefined =>
	n > 0 ? amountOf('guesses', n) : undefined;

export function endingOf(pages: readonly EndedPage[]): Ending {
	const [{ number: n, result, setback }] = pages;
	const why = whyOf(pages);
	const leftOut = guessesInWords(pages.reduce((sum, { guesses = 0 }) => sum + guesses, 0));
	if (pages.length === 1) {
		if (setback)
			return {
				kind: 'warning',
				title: t('ended.page.kept', { n }),
				description: t(`setback.${setback}`),
			};
		if (result === 'failed')
			return {
				kind: 'error',
				title: t('ended.page.failed', { n }),
				...(why && { description: why }),
			};
		if (result === 'partly') return { kind: 'warning', title: t('ended.page.partly', { n }) };
		return {
			kind: 'success',
			title: t('ended.page', { n }),
			...(leftOut && { description: leftOut }),
		};
	}
	const { length: kept } = pages.filter(({ setback }) => setback);
	const count = (wanted: PageResult) =>
		pages.filter(({ result, setback }) => !setback && result === wanted).length;
	const [failed, partly] = [count('failed'), count('partly')];
	const read = pages.length - kept - failed;
	const lost = failed > 0 ? [amountOf('ended.failed', failed), why].filter((text) => !!text) : [];
	const [title, ...others] = [
		read > 0 && amountOf('ended', read),
		partly > 0 && amountOf('ended.partly', partly),
		// Where nothing was read this comes first, and why stands below it.
		...(read > 0 ? [lost.join(': ')] : lost),
		kept > 0 && amountOf('ended.kept', kept),
	].filter((text): text is string => !!text);
	return {
		kind:
			read === 0 && kept === 0 ? 'error' : others.length > 0 || read === 0 ? 'warning' : 'success',
		title,
		...((others.length > 0 || leftOut) && {
			description: [...others, leftOut].filter((text) => !!text).join('. '),
		}),
	};
}
