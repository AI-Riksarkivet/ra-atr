/** How long each step of a piece of work takes. */
import { untrack } from 'svelte';

/** Follow the step that it is at, from now on. The returned function ends that, and says how long each took in ms. */
export function timeSteps(stepNow: () => string | null | undefined): () => Record<string, number> {
	const took: Record<string, number> = {};
	let step = untrack(stepNow);
	let since = performance.now();
	const turnTo = (next: string | null | undefined) => {
		const now = performance.now();
		if (step) took[step] = (took[step] ?? 0) + Math.round(now - since);
		[step, since] = [next, now];
	};
	const stop = $effect.root(() => {
		$effect(() => turnTo(stepNow()));
	});
	return () => {
		stop();
		turnTo(null);
		return took;
	};
}
