/**
 * Tests run with Svelte as the browser has it: its effects run, and what is derived is made anew only when it is told of
 * a change. There is no DOM, which a component wants as soon as it is loaded: a test of something that loads one, or that
 * starts a worker, says `@vitest-environment node`, and gets the Svelte for servers.
 *
 * Nothing is asked for over the network. What a test does not answer itself is refused at once: the answer of a real
 * server comes when it likes, and once came in the middle of the next test.
 */
import type { Environment } from 'vitest/runtime';

export default {
	name: 'svelte-client',
	viteEnvironment: 'client',
	setup(global: typeof globalThis) {
		const { fetch } = global;
		global.fetch = async (what, init) => {
			const { href, protocol } = new URL(what instanceof Request ? what.url : what);
			if (protocol.startsWith('http')) throw new TypeError(`A test asked for ${href}`);
			return fetch(what, init);
		};
		return {
			teardown: () => void (global.fetch = fetch),
		};
	},
} satisfies Environment;
