/** Tells a person, once, that whoever runs the app wants to know how it does, and takes their answer. */
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';
import { BEHIND } from '#lib/shell/notice-room.svelte.ts';
import { telemetry } from './telemetry.svelte.ts';

const NOTICE = 'sharing';

export function tellOfSharing(): void {
	const { to, isOn, isSettled } = telemetry;
	if (!to || isSettled) return;
	const answer = (word: boolean) => () => void (telemetry.isOn = word);
	toast(t(isOn ? 'sharing.told' : 'sharing.asked', { to }), {
		id: NOTICE,
		// It would cover the settings and the log, which have the choice too.
		class: BEHIND,
		description: t('sharing.about'),
		duration: Infinity,
		action: isOn
			? { label: t('sharing.stop'), onClick: answer(false) }
			: { label: t('sharing.begin'), onClick: answer(true) },
		// Closed without a word, it stays as it is.
		onDismiss: () => {
			if (!telemetry.isSettled) telemetry.isOn = isOn;
		},
	});
	void telemetry.settled.then(() => toast.dismiss(NOTICE));
}
