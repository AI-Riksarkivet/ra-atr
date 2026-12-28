import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hearNotes } from '#lib/log/note.fixtures.ts';

const letGo = vi.hoisted(() => vi.fn());
const states = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({
	engine: watched('engine', { ...started(), letGo, facts: { engine: 'Nemotron', on: 'card' } }),
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: watched('reading', { busy: false }),
}));

/** A stand-in whose fields are state, as those of the real one. */
function watched<T extends object>(name: string, fields: T): T {
	const state = $state(fields);
	states.now[name] = state;
	return state;
}
/** A model that is ready, with its files on this computer. */
function started() {
	return { phase: 'ready', model: { id: 'print-reader' } as object | null, kept: ['print-reader'] };
}

const { MINUTES, rest, restAfterReading } = await import('./rest.svelte.ts');
const { engine, reading } = states.now as {
	engine: Omit<ReturnType<typeof started>, 'kept'> & { kept: { has(id: string): boolean } };
	reading: { busy: boolean };
};
const kept = (...ids: string[]) => ({ has: (id: string) => ids.includes(id) });

let stop = () => {};
beforeEach(() => {
	vi.useFakeTimers();
	letGo.mockReset();
	Object.assign(engine, started(), { kept: kept('print-reader') });
	reading.busy = false;
	rest.wanted = true;
	stop = $effect.root(restAfterReading);
	flushSync();
});
afterEach(() => {
	stop();
	vi.useRealTimers();
});

function wait(minutes: number): void {
	flushSync();
	vi.advanceTimersByTime(minutes * 60_000);
}

describe('a model that nobody reads with', () => {
	it('leaves the memory after some minutes, which is noted', () => {
		const notes = hearNotes();
		wait(MINUTES - 0.1);
		expect(letGo).not.toHaveBeenCalled();
		wait(0.2);
		expect(letGo).toHaveBeenCalledOnce();
		expect(notes).toMatchObject([
			{ level: 'info', name: 'engine.rest', facts: { engine: 'Nemotron', on: 'card' } },
		]);
	});

	it('stays as long as something is read, and for as many minutes after that', () => {
		wait(MINUTES - 1);
		reading.busy = true;
		wait(3 * MINUTES);
		expect(letGo).not.toHaveBeenCalled();
		reading.busy = false;
		wait(MINUTES - 1);
		expect(letGo).not.toHaveBeenCalled();
		wait(1);
		expect(letGo).toHaveBeenCalledOnce();
	});

	it.each<[string, () => void]>([
		['the person wants it to stay', () => (rest.wanted = false)],
		// It would have to be downloaded again.
		['its files are not on this computer', () => (engine.kept = kept())],
		['a server reads', () => (engine.model = null)],
		['it is still being started', () => (engine.phase = 'loading')],
		['it is not started', () => (engine.phase = 'off')],
	])('stays where %s', (_, make) => {
		make();
		wait(3 * MINUTES);
		expect(letGo).not.toHaveBeenCalled();
	});
});
