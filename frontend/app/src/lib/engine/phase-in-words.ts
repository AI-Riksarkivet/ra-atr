/** Where what reads stands, in a word or two. */
import { t } from '#lib/i18n.svelte.ts';
import { engine } from './engine.svelte.ts';

export const phaseInWords = (): string =>
	engine.phase === 'away' && engine.model
		? t('engine.phase.away.model')
		: t(`engine.phase.${engine.phase}`);
