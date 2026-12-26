/** Tells a person of what went wrong and nobody had foreseen. */
import { updated } from '$app/state';
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';
import { logSheet } from './log-sheet.svelte.ts';
import type { Name, Note } from './note.ts';

/** What nothing else in the app tells of. */
const TOLD: Partial<Record<Name, 'fault' | 'part'>> = { 'app.fault': 'fault', 'app.part': 'part' };

/** One notice, however often it happens: something that goes wrong in every picture that is drawn would fill the screen. */
const NOTICE = { id: 'fault', duration: 15_000 };

export async function tellFault({ name }: Note): Promise<void> {
	const kind = TOLD[name];
	if (!kind) return;
	// The parts of an older version are taken away when a newer one is put up.
	if (kind === 'part' && (await isOld())) {
		toast.warning(t('newer.title'), {
			...NOTICE,
			duration: Infinity,
			description: t('newer.about'),
			action: { label: t('newer.load'), onClick: () => location.reload() },
		});
		return;
	}
	// There it stands already.
	if (logSheet.open) return;
	toast.error(t(`${kind}.title`), {
		...NOTICE,
		description: t(`${kind}.about`),
		action: { label: t('log.show'), onClick: () => (logSheet.open = true) },
	});
}

/** The notice has led to where it says more, or a person has gone there without it: it would only be in the way. */
export const faultSeen = () => void toast.dismiss(NOTICE.id);

/** Whether a newer version of the app has been put up since this one was loaded. */
const isOld = (): Promise<boolean> => updated.check().catch(() => false);
