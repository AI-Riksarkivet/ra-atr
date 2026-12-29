/** A word to the person on what was changed on several pages at once, with the way back while there is one. */
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { edits, type Turned } from '#lib/library/edits.svelte.ts';

/** One notice: what was taken back is not said to be there still. */
const NOTICE = 'together';
let stop: (() => void) | undefined;

export function tellTogether({ how, of, places, pages, left }: Turned): void {
	stop?.();
	stop = undefined;
	const what = {
		places: amountOf('replace.places', places),
		pages: amountOf('pages', pages),
	};
	const title = places === 0 ? t('replace.done.none') : t(`replace.done.${how}`, what);
	const description = left > 0 ? amountOf(`replace.left.${how}`, left) : undefined;
	(left > 0 ? toast.warning : toast)(title, {
		id: NOTICE,
		description,
		// It is the way back from many changes at once.
		duration: 20_000,
		action:
			how !== 'undo' && pages > 0
				? {
						label: t('undo'),
						onClick: () => {
							void edits.turn('undo', of);
							// The notice is gone then: the keyboard goes back to where the change was begun.
							document
								.querySelector<HTMLElement>('[data-action="replace-open"]')
								?.focus({ preventScroll: true });
						},
					}
				: undefined,
	});
	if (how === 'undo' || pages === 0) return;
	stop = $effect.root(() => {
		$effect(() => {
			if (!edits.canTurn('undo', of)) toast.dismiss(NOTICE);
		});
	});
}
