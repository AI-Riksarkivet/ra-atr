/** On to the next line that the model was unsure of, with a word to the person where there is none left. */
import { toast } from '@ui-kit/core/toast';
import { certaintyOf } from '@ra-atr/document';
import type { PageTarget } from '@ra-atr/page-viewer';
import { outcomeOf } from '#lib/engine/outcome.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { checkPage, mayCheck } from './check-page.ts';
import type { TextView } from './text-view.svelte.ts';

export function checkOn(view: TextView): PageTarget | null {
	const to = view.checkOn();
	if (!view.isInDoubt) {
		const { page } = view;
		const isKnown = page.lines.some((line) => certaintyOf(line) !== null);
		const why = !isKnown ? 'unknown' : view.narrowed ? 'none.shown' : 'none';
		const isLeft = !view.narrowed && mayCheck(page) && outcomeOf(page) !== 'checked';
		// One notice, however often it is asked for.
		toast(t(`unsure.${why}`), {
			id: 'unsure',
			action: isLeft ? { label: t('page.check'), onClick: () => checkPage(page) } : undefined,
		});
	}
	return to;
}
