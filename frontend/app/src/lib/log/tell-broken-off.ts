/** Tells a person who is back why the app was gone: a browser that runs out of memory ends it without a word. */
import { toast } from '@ui-kit/core/toast';
import { t } from '#lib/i18n.svelte.ts';
import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
import { log } from './log.svelte.ts';
import { note } from './note.ts';

export async function tellBrokenOff(): Promise<void> {
	const doing = await log.brokenOff();
	if (!doing) return;
	const { what, engine } = doing;
	note('warning', 'app.break', 'The last visit broke off while the app was busy', {
		facts: { while: what, engine },
	});
	toast.warning(t('broke.title'), {
		id: 'broke-off',
		description: t(`broke.${what}`, { engine }),
		duration: 30_000,
		action: { label: t('engine.other'), onClick: () => (engineDialog.open = true) },
	});
}
