import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Trouble from './trouble.ts';

let module: typeof Trouble;
const write = vi.fn();
const { error } = console;

// A worker is in trouble for as long as it lives: each test gets a module of its own.
beforeEach(async () => {
	vi.resetModules();
	write.mockClear();
	console.error = write;
	module = await import('./trouble.ts');
	module.watchGpu();
});
afterEach(() => {
	console.error = error;
});

/** What `checkGpu` finds. */
const found = (): string | null => {
	try {
		module.checkGpu();
		return null;
	} catch (thrown) {
		return (thrown as Error).name;
	}
};

describe('the graphics card', () => {
	it('is full where the log says so, whatever the call that failed complains of', () => {
		console.error(
			'2026-12-22 [E:onnxruntime:, webgpu_context.cc:379] WebGPU device error(3): vkAllocateMemory failed',
		);
		expect(write).toHaveBeenCalledOnce();
		const failed = new Error('WebGPU error scope failed. type=2. [Invalid Buffer (unlabeled)]');
		expect(module.reasonOf(failed).name).toBe(module.MEMORY_FULL);
		expect(found()).toBe(module.MEMORY_FULL);
	});

	it('is full where the call that failed says so itself', () => {
		const failed = new Error('failed to call OrtRun(). WebGPU device error(3): out of memory');
		expect(module.reasonOf(failed).name).toBe(module.MEMORY_FULL);
		expect(found()).toBe(module.MEMORY_FULL);
	});

	it('is lost when the system took it away, and not when it was let go of', () => {
		console.error('WebGPU device lost (2): Device was destroyed.');
		expect(found()).toBeNull();
		console.error('WebGPU device lost (1): The GPU process crashed.');
		expect(found()).toBe(module.MODEL_BROKEN);
	});

	it('is well after the notices of an ordinary load, and a call that failed for another reason', () => {
		console.error('[W:onnxruntime:, session_state.cc:1280] Some nodes were not assigned', 'to it');
		const failed = new Error('Got invalid dimensions');
		expect(module.reasonOf(failed)).toBe(failed);
		expect(found()).toBeNull();
	});
});

describe('an error', () => {
	it('of the browser’s own, whose name is fixed, gets another name as well', () => {
		const error = new DOMException('The device was lost.', 'OperationError');
		expect(module.named(module.MODEL_BROKEN, error)).toMatchObject({
			name: module.MODEL_BROKEN,
			message: 'The device was lost.',
			cause: error,
		});
	});

	it('keeps its name from a worker to the page', () => {
		const told = module.tell(module.named(module.CUT_OFF, new Error('network error')));
		expect(module.untold(structuredClone(told))).toMatchObject({
			name: module.CUT_OFF,
			message: 'network error',
		});
		expect(module.tell('a text')).toEqual({ name: 'Error', message: 'a text' });
	});
});
