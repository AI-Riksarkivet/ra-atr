/** What is said of how well a model goes with this computer: in the choice of what reads, and before a download. */
import { isTauri } from '@tauri-apps/api/core';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import type { BrowserEngine } from './engines.ts';
import { fitOf, type Computer, type Place, type Verdict } from './fit.ts';
import { paceOf } from './pace.ts';

/** `Runs here, on the graphics card (NVIDIA)`. */
export function verdictInWords(verdict: Verdict, { graphics, memory }: Computer): string {
	const maker = typeof graphics === 'string' ? '' : graphics.maker;
	return t(`fit.${verdict}`, { maker: maker && ` (${maker})`, n: memory ?? '' });
}

/** What a person can do about it; null where that is nothing. */
export function adviceOn(verdict: Verdict): string | null {
	if (verdict === 'card' || verdict === 'processor') return null;
	// The browser goes by a setting of Windows, and takes the built-in one unless told otherwise.
	if (verdict === 'builtIn')
		return /Windows/.test(navigator.userAgent) ? t('fit.builtIn.windows') : null;
	return t(verdict === 'noWebGpu' && isTauri() ? 'fit.noWebGpu.desktop' : `fit.${verdict}.do`);
}

/** The gigabytes that the page holds beside what lies on the card. */
const BESIDE = 1.3;

/** `Takes 3–5 GB of the graphics card’s memory`. */
export function memoryInWords({ card, processor }: BrowserEngine, on: Place): string {
	if (on === 'processor') return t('engine.takes.processor', { n: processor!.memory });
	// Graphics that are a part of the processor have the computer's memory, as the page has.
	const besides = on === 'builtIn' ? BESIDE : 0;
	const [from, to] = [card!.least, card!.most].map((most) => Math.round(most + besides));
	const n = from === to ? `${to}` : `${from}–${to}`;
	return t(on === 'card' ? 'engine.takes.card' : 'engine.takes.processor', { n });
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** How long a page takes: as it was here, or else as it was where that was measured. Null where nobody knows. */
export function paceInWords(model: BrowserEngine, computer: Computer): string | null {
	const { id, processor, gives } = model;
	const { on } = fitOf(model, computer);
	const here = on && paceOf(id, on);
	if (here) return t('pace.here', { time: roughly(here) });
	if (on === 'processor' && processor)
		return t('pace.processor', { time: roughly(processor.minutes * MINUTE) });
	return on === 'builtIn' && gives === 'blocks' ? t('pace.builtIn') : null;
}

/** `3 seconds`, `25 seconds`, `2 minutes`. */
function roughly(ms: number): string {
	const [unit, n] =
		ms < 57.5 * SECOND ? (['second', ms / SECOND] as const) : (['minute', ms / MINUTE] as const);
	const step = n < 10 ? 1 : 5;
	const amount = Math.max(1, Math.round(n / step) * step);
	return amount.toLocaleString(getLocale(), { style: 'unit', unit, unitDisplay: 'long' });
}
