/** What goes on by itself while the person waits for it, and what would be lost if the window were closed now. */
import { amountOf } from '#lib/amounts.ts';
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { Question } from './question.svelte.ts';

/**
 * `unkept`: texts, in a browser that keeps nothing; `saving`: a file that is not whole yet; `copying`: pictures that the
 * person has opened; `reading`: nothing but the time, since what was read is kept.
 */
type Loss = 'unkept' | 'saving' | 'copying' | 'reading';

class AtWork {
	/** So many files are being written for the person. */
	#files = $state(0);

	/** Whether something goes on that takes its time. */
	readonly isBusy: boolean = $derived(
		this.#files > 0 || library.isCopying || reading.busy || engine.phase === 'loading',
	);

	/**
	 * How much is done of a reading, or of the start of what reads, from 0 to 1; null where there is no telling. Of a server
	 * that is asked again in the middle of a reading there is none: the reading stays where it is.
	 */
	readonly share: number | null = $derived.by(() => {
		const { percent } = engine.progress;
		if (engine.phase === 'loading' && percent !== null) return percent / 100;
		const { at, of } = reading.progress;
		return reading.busy && of > 1 ? (at - 1) / of : null;
	});

	/** The worst of what would be lost; null for nothing. */
	readonly loss: Loss | null = $derived.by(() => {
		const isLost = library.outdated
			? library.isAhead
			: !library.keeps && library.volumes.some(hasText);
		if (isLost) return 'unkept';
		if (this.#files > 0) return 'saving';
		if (library.isCopying) return 'copying';
		return reading.busy ? 'reading' : null;
	});

	/** Have it known, as long as this goes on, that a file is written. */
	async writing<T>(work: () => Promise<T>): Promise<T> {
		this.#files++;
		try {
			return await work();
		} finally {
			this.#files--;
		}
	}

	/** What a person who closes the window is asked; null where they may. */
	question(): Question | null {
		const { loss } = this;
		if (!loss) return null;
		const { at, of } = reading.progress;
		return {
			title: t(`leave.${loss}`),
			body: loss === 'reading' ? amountOf('leave.rest', of - at + 1) : t(`leave.${loss}.about`),
			yes: t('leave'),
			destructive: loss !== 'reading',
		};
	}
}

/** Somebody had it read. The examples come with their text. */
const hasText = ({ kind, pages }: (typeof library.volumes)[number]): boolean =>
	kind !== 'examples' && pages.some(({ groups }) => groups.length > 0);

export const atWork = new AtWork();
