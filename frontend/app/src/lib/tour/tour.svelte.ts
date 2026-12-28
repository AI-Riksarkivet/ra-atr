/**
 * Whether a person is being shown round. What says what to do is fetched when they ask for it: the start page has the
 * button for it, and waits for nothing else.
 */
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { pagePath } from '#lib/addresses.ts';
import { library } from '#lib/library/library.svelte.ts';
import { staysHere } from '#lib/start/still-here.ts';
import type Box from './Tour.svelte';

class Tour {
	/** What says what to do, over the open page; null while nobody is shown round. */
	box = $state.raw<typeof Box | null>(null);

	/** Show the person round, from the beginning. It is on the app's own letter, which comes back where it was removed. */
	async begin(): Promise<void> {
		const isHere = staysHere();
		this.end();
		const [{ default: box }, { id: volumeId }] = await Promise.all([
			import('./Tour.svelte'),
			library.addExamples(),
		]);
		if (!isHere()) return;
		await goto(resolve(pagePath({ volumeId, id: `${volumeId}/1` })));
		this.box = box;
	}

	end(): void {
		this.box = null;
	}
}

export const tour = new Tour();
