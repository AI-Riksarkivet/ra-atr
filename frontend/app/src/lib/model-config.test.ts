import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAGGER_FILES } from '@ra-atr/reading';
import {
	FORMER_FILES,
	getModelFetchHeaders,
	getModelUrls,
	MODEL_PROFILES,
} from './model-config.ts';

describe.each(Object.values(MODEL_PROFILES))('$name.en', (profile) => {
	it('has its files where every visitor can fetch them', () => {
		for (const url of Object.values(getModelUrls(profile)))
			expect(new URL(url).origin).toBe('https://huggingface.co');
	});

	it('reads none of the files that go when the app starts', () => {
		for (const url of Object.values(getModelUrls(profile))) expect(FORMER_FILES).not.toContain(url);
	});
});

it('does not take away the model that suggests tags', () => {
	for (const url of Object.values(TAGGER_FILES)) expect(FORMER_FILES).not.toContain(url);
});

describe('getModelFetchHeaders', () => {
	beforeEach(() => vi.stubGlobal('sessionStorage', { getItem: () => 'hf_secret' }));
	afterEach(() => vi.unstubAllGlobals());

	it('sends the token to Hugging Face', () => {
		expect(getModelFetchHeaders('https://huggingface.co/model.onnx')).toEqual({
			Authorization: 'Bearer hf_secret',
		});
	});

	it.each([
		'https://huggingface.co.example.org/model.onnx',
		'https://huggingface.co@example.org/model.onnx',
		'http://huggingface.co/model.onnx',
		'https://example.org/https://huggingface.co/model.onnx',
	])('does not send it to %s', (url) => {
		expect(getModelFetchHeaders(url)).toEqual({});
	});

	it('does without a token where storage is turned off', () => {
		vi.stubGlobal('sessionStorage', {
			getItem() {
				throw new Error('SecurityError');
			},
		});
		expect(getModelFetchHeaders('https://huggingface.co/model.onnx')).toEqual({});
	});
});
