/** What is said of how well a model goes with this computer: in the choice of what reads, and before a download. */
import { isTauri } from '@tauri-apps/api/core';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import type { BrowserEngine } from './engines.ts';
import { fitOf, type Computer, type Place, type Trait, type Verdict } from './fit.ts';
import { paceOf } from './pace.ts';

const about = ({ graphics, memory }: Computer) => {
	const maker = typeof graphics === 'string' ? '' : graphics.maker;
	return { maker: maker && ` (${maker})`, n: memory ?? '' };
};

/** `Runs here, on the graphics card (NVIDIA)`. */
export function verdictInWords(verdict: Verdict, computer: Computer): string {
	const needsCard = verdict === 'insecure' || verdict === 'noWebGpu' || verdict === 'noCard';
	return needsCard ? t('fit.needsCard') : t(`fit.${verdict}`, about(computer));
}

/** The same of the computer itself: `The browser has found no graphics card that it can use. …` */
export const computerInWords = (trait: Trait, computer: Computer): string =>
	t(`here.${trait}`, about(computer));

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

/** `While it reads, it takes 3–6 GB of the graphics card’s memory.` */
export function memoryInWords({ card, processor }: BrowserEngine, on: Place): string {
	if (on === 'processor') return t('engine.takes.processor', { n: processor!.memory });
	// Graphics that are a part of the processor have the computer's memory, as the page has.
	const besides = on === 'builtIn' ? BESIDE : 0;
	// Rounded up: a card with 2 GB has too little for what takes 2.4.
	const [from, to] = [card!.least, card!.most].map((most) => Math.ceil(most + besides));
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

/** The same in a column of its own: `3 sec`, `2 min`, and where nobody knows it better `seconds` or `minutes`. */
export function paceInShort(model: BrowserEngine, computer: Computer): string {
	const { id, processor, gives } = model;
	const { on } = fitOf(model, computer);
	const here = on && paceOf(id, on);
	if (here) return roughly(here, 'short');
	if (on === 'card') return t('pace.seconds');
	const minutes = on === 'builtIn' ? (gives === 'blocks' ? 1 : null) : processor?.minutes;
	return minutes ? roughly(minutes * MINUTE, 'short') : t('pace.minutes');
}

/** `3 seconds`, `25 seconds`, `1.5 minutes`, `5 minutes`. */
function roughly(ms: number, unitDisplay: 'long' | 'short' = 'long'): string {
	const [unit, n] =
		ms < 57.5 * SECOND ? (['second', ms / SECOND] as const) : (['minute', ms / MINUTE] as const);
	const step = n >= 10 ? 5 : unit === 'minute' && n < 3 ? 0.5 : 1;
	const amount = Math.max(1, Math.round(n / step) * step);
	return amount.toLocaleString(getLocale(), { style: 'unit', unit, unitDisplay });
}
