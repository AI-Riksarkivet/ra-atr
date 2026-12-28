/**
 * Lets a model leave the memory once nothing was read for a while. As long as it is started it holds several GB of the
 * computer's memory, or of its graphics card, which are missing wherever else the person works. The next reading starts
 * it again from its files on this computer.
 */
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { keep, recall } from '#lib/kept.ts';
import { note } from '#lib/log/note.ts';

const KEY = 'ra-atr-rest';

/** So long after the last reading, or after its start. */
export const MINUTES = 10;

class Rest {
	#wanted = $state(recall(KEY) !== 'no');

	/** The person wants the memory back by itself. */
	get wanted(): boolean {
		return this.#wanted;
	}
	set wanted(wanted: boolean) {
		this.#wanted = wanted;
		keep(KEY, wanted ? undefined : 'no');
	}
}

export const rest = new Rest();

/** Called as a component is made: as long as that is there, models leave the memory by themselves. */
export function restAfterReading(): void {
	/** Without its files on this computer it would have to be downloaded again. */
	const isIdle = $derived(
		engine.phase === 'ready' &&
			engine.model !== null &&
			engine.kept.has(engine.model.id) &&
			!reading.busy,
	);
	$effect(() => {
		if (!rest.wanted || !isIdle) return;
		const timer = setTimeout(() => {
			note('info', 'engine.rest', 'A model left the memory, as nothing was read', {
				facts: engine.facts,
			});
			engine.letGo();
		}, MINUTES * 60_000);
		return () => clearTimeout(timer);
	});
}
