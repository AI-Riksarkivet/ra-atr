/** A word to the person on what was changed on several pages at once, with the way back while there is one. */
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { edits, type Turned } from '#lib/library/edits.svelte.ts';

/** One notice: what was taken back is not said to be there still. */
const NOTICE = 'together';
/** The button that the change was begun with. */
const BEGUN = {
	words: 'replace-open',
	tags: 'tags',
	scans: 'arrange-picked',
	kinds: 'accept-kinds',
} as const;
let stop: (() => void) | undefined;

export function tellTogether({ how, of, places, pages, left }: Turned): void {
	stop?.();
	stop = undefined;
	const what = {
		places: amountOf('replace.places', places),
		pages: amountOf('pages', pages),
	};
	const isTags = of.what === 'tags';
	const isScans = of.what === 'scans';
	const title =
		of.what === 'kinds'
			? t(places === 0 ? 'kinds.done.none' : `kinds.done.${how}`, {
					n: amountOf('kinds.pictures', places),
					pages: what.pages,
				})
			: isScans
				? amountOf(`scans.${how}`, pages)
				: places === 0
					? t(isTags ? 'tags.done.none' : 'replace.done.none')
					: t(isTags && how !== 'undo' ? `tags.done.${how}` : `replace.done.${how}`, what);
	const description =
		left > 0
			? amountOf(
					isScans
						? 'scans.left'
						: isTags && how === 'made'
							? 'tags.left.made'
							: `replace.left.${how}`,
					left,
				)
			: undefined;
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
								.querySelector<HTMLElement>(`[data-action="${BEGUN[of.what]}"]`)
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
