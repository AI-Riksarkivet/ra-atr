/** Tells a person of opened files that are gone before the app has a copy of them. */
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';

/** Say which of the volume's there are, or that no more where there are none. */
export function tellLost(volume: Volume): void {
	const lost = library.lostOf(volume);
	const id = `lost-${volume.id}`;
	if (lost.length === 0) {
		toast.dismiss(id);
		return;
	}
	const [{ name }] = lost;
	toast.warning(amountOf('kept.lost', lost.length, { name }), {
		id,
		description: amountOf('kept.lost.why', lost.length, { name }),
		// Until the person has seen it: a page without its picture is easily missed among a thousand.
		duration: Infinity,
		action: { label: t('tryAgain'), onClick: () => void library.copyAgain(volume) },
	});
}
