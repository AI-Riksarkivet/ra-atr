import * as ort from 'onnxruntime-web/wasm';
import { expect, it, vi } from 'vitest';
import { onProcessor } from './on-processor.ts';

vi.mock('onnxruntime-web/wasm', () => ({ InferenceSession: { create: vi.fn() } }));

it('lets go of the memory of a file once the runtime has the model, and not before', async () => {
	const file = new Uint8Array([8, 8]).buffer;
	const create = vi.mocked(ort.InferenceSession.create);
	let meanwhile = 0;
	create.mockImplementation(async () => {
		meanwhile = file.byteLength;
		return 'session' as unknown as ort.InferenceSession;
	});
	expect(await onProcessor(file)).toBe('session');
	expect([meanwhile, file.byteLength]).toEqual([2, 0]);
});
