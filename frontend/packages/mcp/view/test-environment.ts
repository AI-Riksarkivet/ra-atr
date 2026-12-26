/**
 * Tests run with Svelte as the browser has it: its effects run, and what is derived is made anew only when it is told of
 * a change. There is no DOM, which a component wants as soon as it is loaded: a test of something that loads one, or that
 * starts a worker, says `@vitest-environment node`, and gets the Svelte for servers.
 */
import type { Environment } from 'vitest/runtime';

export default {
	name: 'svelte-client',
	viteEnvironment: 'client',
	setup: () => ({ teardown() {} }),
} satisfies Environment;
