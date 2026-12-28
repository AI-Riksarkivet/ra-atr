/** Tells a person of opened files of which the app has no copy: they were gone before, or it was closed too early. */
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { chooseMissing } from '#lib/start/open.ts';

/** Say which of the volume's there are, or that no more where there are none. */
export function tellLost(volume: Volume): void {
	const id = `lost-${volume.id}`;
	const lost = library.lostOf(volume);
	const missing = library.missingOf(volume);
	const [first] = [...lost, ...missing];
	if (!first) {
		toast.dismiss(id);
		return;
	}
	const { name } = first;
	// Those that this visit has opened come first: their disk may only have to be connected again.
	const [title, description, action] =
		lost.length > 0
			? [
					amountOf('kept.lost', lost.length, { name }),
					amountOf('kept.lost.why', lost.length, { name }),
					{ label: t('tryAgain'), onClick: () => void library.copyAgain(volume) },
				]
			: [
					amountOf('kept.left', missing.length, { name }),
					amountOf('kept.left.why', missing.length),
					{ label: t('kept.left.choose'), onClick: () => void chooseMissing(volume) },
				];
	// Until the person has seen it: a page without its picture is easily missed among a thousand.
	toast.warning(title, { id, description, duration: Infinity, action });
}
