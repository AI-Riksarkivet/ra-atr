/** Copying, with its outcome said: a browser may refuse it. */
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';
import { ticks } from '#lib/ui/answer.svelte.ts';

/** Put text, a picture, or both on the clipboard; a program that takes only one of them gets that one. */
export async function copy({
	text,
	picture,
}: {
	text?: string;
	picture?: Promise<Blob>;
}): Promise<void> {
	try {
		if (picture)
			// The item is made in the click itself, with the picture to come: Safari takes no later one.
			await navigator.clipboard.write([
				new ClipboardItem({
					'image/png': picture,
					...(text ? { 'text/plain': new Blob([text], { type: 'text/plain' }) } : {}),
				}),
			]);
		else await navigator.clipboard.writeText(text ?? '');
		ticks();
		toast.success(t('copy.done'));
	} catch {
		toast.error(t('copy.refused'));
	}
}
