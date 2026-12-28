/** Whether the app itself can be reached: what it is made of is fetched when it is needed. */
import { resolve } from '$app/paths';
import { pause, waitAfter } from '#lib/engine/pause.ts';

export const isReachable = (): Promise<boolean> =>
	fetch(resolve('/'), { method: 'HEAD', cache: 'no-store' }).then(
		() => true,
		() => false,
	);

/**
 * True as soon as the app can be reached again. False at once where it can be reached all along: then something else is
 * wrong, and would be again. `signal`: nobody waits for it any more.
 */
export async function reachableAgain(signal: AbortSignal): Promise<boolean> {
	for (let tries = 1; !signal.aborted; tries++) {
		if (await isReachable()) return tries > 1;
		await pause(waitAfter(tries), signal);
	}
	return false;
}
