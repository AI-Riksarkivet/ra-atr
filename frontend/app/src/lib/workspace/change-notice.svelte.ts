/** A word to the person on what they have changed on a page, with the way back for as long as it is the last change. */
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** One notice, however many changes there are: the next takes its place. */
const NOTICE = 'change';
let stop: (() => void) | undefined;

/** Say what the last change of the page was, and what came of it that the person would not expect (`but`). */
export function tellChange(page: ImageDocument, what: string, but?: string): void {
	const change = edits.last(page);
	/** Neither taken back nor followed by another one. */
	const isLast = (): boolean => edits.last(page) === change;
	(but ? toast.warning : toast)(what, {
		id: NOTICE,
		description: but,
		duration: but ? 10_000 : undefined,
		action: { label: t('undo'), onClick: () => void (isLast() && edits.undo(page)) },
	});
	stop?.();
	stop = $effect.root(() => {
		$effect(() => {
			if (!isLast()) toast.dismiss(NOTICE);
		});
	});
}
