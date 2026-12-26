import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ortFiles } from './ort-build.ts';

afterEach(() => vi.unstubAllGlobals());

function browser(brands: string[] | undefined, waits: boolean): void {
	vi.stubGlobal(
		'navigator',
		brands && { userAgentData: { brands: brands.map((brand) => ({ brand })) } },
	);
	if (!brands) vi.stubGlobal('navigator', {});
	vi.stubGlobal('WebAssembly', waits ? { Suspending: class {} } : {});
}

describe('ortFiles', () => {
	const ofJspi = {
		mjs: '/ort/1/ort-wasm-simd-threaded.jspi.mjs',
		wasm: '/ort/1/ort-wasm-simd-threaded.jspi.wasm',
	};
	const ofAsyncify = {
		mjs: '/ort/1/ort-wasm-simd-threaded.asyncify.mjs',
		wasm: '/ort/1/ort-wasm-simd-threaded.asyncify.wasm',
	};

	it('are those of the build that lets the browser wait, in a Chromium that can', () => {
		browser(['Not A Brand', 'Chromium', 'Microsoft Edge'], true);
		expect(ortFiles('/ort/1/')).toEqual(ofJspi);
	});

	it('are those of the other in an older one, and in browsers where it was not tried', () => {
		browser(['Chromium'], false);
		expect(ortFiles('/ort/1/')).toEqual(ofAsyncify);
		browser(undefined, true);
		expect(ortFiles('/ort/1/')).toEqual(ofAsyncify);
		browser(['Not A Brand'], true);
		expect(ortFiles('/ort/1/')).toEqual(ofAsyncify);
	});
});

// The package has a script for each build. Both are the same but for the names of the files and what is only possible
// with JSPI, so the one we bundle starts either. Should this fail with a newer version, look at what differs.
it('is asked for by one script', () => {
	const lines = (name: string) =>
		readFileSync(`node_modules/onnxruntime-web/dist/ort.${name}.mjs`, 'utf8')
			.split('\n')
			.filter((line) => !line.startsWith('//# sourceMappingURL'));
	const [ours, other] = [lines('webgpu'), lines('jspi')];
	expect(other).toHaveLength(ours.length);
	const different = ours.filter((line, i) => line !== other[i]);
	expect(
		different.filter((line) => !/import\.meta\.url|\bfalse \?|if \(false\)/.test(line)),
	).toEqual([]);
	expect(different.length).toBeLessThan(8);
});
