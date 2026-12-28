import { describe, expect, it } from 'vitest';
import { EndpointError } from '@ra-atr/reading';
import { CUT_OFF, DEVICE_UNFIT, MEMORY_FULL, MODEL_BROKEN, named } from '#lib/trouble.ts';
import { failureOf } from './failure.ts';

describe('what went wrong', () => {
	it.each([
		[MEMORY_FULL, 'memory'],
		[DEVICE_UNFIT, 'unfit'],
		[MODEL_BROKEN, 'broken'],
		[CUT_OFF, 'network'],
	])('%s is trouble with the engine', (name, trouble) => {
		expect(failureOf(named(name, 'why'))).toEqual({ trouble, detail: 'why' });
	});

	it.each([
		"[wasm] RuntimeError: Aborted(NetworkError: Failed to execute 'send' on 'XMLHttpRequest': Failed to load 'https://a/ort.wasm'.). Build with -sASSERTIONS for more info.",
		'[webgpu] TypeError: Failed to fetch dynamically imported module: https://a/ort.mjs',
		'[wasm] TypeError: Importing a module script failed.',
	])('is trouble with the network where the runtime itself did not arrive: %s', (why) => {
		const detail = `no available backend found. ERR: ${why}`;
		expect(failureOf(new Error(detail))).toEqual({ trouble: 'network', detail });
		expect(failureOf(named(DEVICE_UNFIT, detail)).trouble).toBe('network');
	});

	it('is not trouble with the network where the runtime found no graphics card', () => {
		const detail = 'no available backend found. ERR: [webgpu] Error: Failed to get GPU adapter.';
		expect(failureOf(new Error(detail))).toEqual({ detail });
	});

	it('is trouble with a program that broke off, which runs on no more', () => {
		const error = new WebAssembly.RuntimeError('unreachable executed');
		expect(failureOf(error)).toEqual({ trouble: 'broken', detail: 'unreachable executed' });
	});

	it('is trouble with a server that is gone or wants a key', () => {
		expect(failureOf(new EndpointError('unreachable', 'http://a:8000'))).toEqual({
			trouble: 'unreachable',
			detail: 'http://a:8000',
		});
		expect(failureOf(new EndpointError('key', '401')).trouble).toBe('key');
		expect(failureOf(new EndpointError('busy', '502 Bad Gateway')).trouble).toBe('busy');
	});

	it('is about the page where a server answers, or nothing is known', () => {
		const refused = new EndpointError('answer', 'image too large (400)', undefined, 'refused');
		expect(failureOf(refused)).toEqual({ detail: 'image too large (400)' });
		expect(failureOf(new Error('no such picture'))).toEqual({ detail: 'no such picture' });
	});

	it('is trouble with whatever answers in place of the server, which would do so for each page', () => {
		const detail = 'http://a:8000/v1/chat/completions';
		expect(failureOf(new EndpointError('answer', detail))).toEqual({ trouble: 'answer', detail });
	});
});
