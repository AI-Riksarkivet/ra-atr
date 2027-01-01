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
import type More from './TourOn.svelte';

class Tour {
	/** What says what to do, over the open page; null while nobody is shown round. */
	box = $state.raw<typeof Box | null>(null);
	/** What goes on with it on the search page. */
	more = $state.raw<typeof More | null>(null);
	/** So many steps came before that. */
	before = 0;
	/** The person is on the way to the search page, or there. */
	get isOn(): boolean {
		return this.more !== null;
	}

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

	/** From the letter to the search page, after so many steps. */
	async goOn(before: number): Promise<void> {
		const isHere = staysHere();
		const { default: more } = await import('./TourOn.svelte');
		if (!isHere() || !this.box) return;
		this.before = before;
		this.more = more;
		await goto(resolve('/search'));
		this.box = null;
	}

	end(): void {
		this.box = this.more = null;
	}
}

export const tour = new Tour();
