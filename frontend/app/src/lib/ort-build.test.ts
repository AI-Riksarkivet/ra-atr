import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildsFor, FOR_THE_PROCESSOR, ortFiles } from './ort-build.ts';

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

describe('ortFiles, for the models that only the processor works on', () => {
	it('are those of the build without a graphics card, in every browser', () => {
		browser(['Chromium'], true);
		expect(ortFiles('/ort/1/', FOR_THE_PROCESSOR)).toEqual({
			mjs: '/ort/1/ort-wasm-simd-threaded.mjs',
			wasm: '/ort/1/ort-wasm-simd-threaded.wasm',
		});
	});
});

describe('buildsFor', () => {
	const edge = ['Not A Brand', 'Chromium', 'Microsoft Edge'];
	const all = ['', '.asyncify', '.jspi'].map((build) => `ort-wasm-simd-threaded${build}`);

	it.each([
		['windows', edge],
		['darwin', undefined],
		['linux', undefined],
	])('gives the desktop app what its window on %s asks for, old or new', (system, brands) => {
		const brought = buildsFor(system).map((build) => `/ort/1/${build}.wasm`);
		for (const waits of [false, true]) {
			browser(brands, waits);
			expect(brought).toContain(ortFiles('/ort/1/').wasm);
			expect(brought).toContain(ortFiles('/ort/1/', FOR_THE_PROCESSOR).wasm);
		}
	});

	it('leaves out what a window that is no Chromium would never ask for', () => {
		expect(buildsFor('darwin')).toEqual(all.slice(0, 2));
		expect(buildsFor('linux')).toEqual(all.slice(0, 2));
		expect(buildsFor('windows')).toEqual(all);
	});

	it('gives a site all of them, as any browser may open it', () => {
		expect(buildsFor(undefined)).toEqual(all);
	});
});

describe("ortFiles, in the desktop app's window on Windows", () => {
	/** The app's own files there, as a worker gets them when it asks for one at once. */
	function theApp(files: Record<string, string>): void {
		vi.stubGlobal('location', new URL('http://tauri.localhost/_app/immutable/workers/reader.js'));
		vi.stubGlobal(
			'XMLHttpRequest',
			class {
				status = 0;
				responseText = '';
				#address = '';
				#later = true;
				open(_method: string, address: string, later = true): void {
					this.#address = address;
					this.#later = later;
				}
				send(): void {
					if (this.#later) return;
					const text = files[this.#address];
					this.status = text === undefined ? 404 : 200;
					this.responseText = text ?? 'Not found';
				}
			},
		);
	}

	const BASE = 'http://tauri.localhost/ort/1/';

	it('hold the script itself, which a worker within a worker would wait for in vain', async () => {
		theApp({ [`${BASE}ort-wasm-simd-threaded.mjs`]: 'export default "åäö";' });
		const { mjs, wasm } = ortFiles(BASE, FOR_THE_PROCESSOR);

		expect(mjs).toMatch(/^blob:/);
		const script = await fetch(mjs);
		expect(await script.text()).toBe('export default "åäö";');
		// Else no browser runs it as a module.
		expect(script.headers.get('content-type')).toMatch(/^text\/javascript\b/);
		expect(wasm).toBe(`${BASE}ort-wasm-simd-threaded.wasm`);
	});

	it('fail where the script is not there', () => {
		theApp({});
		expect(() => ortFiles(BASE, FOR_THE_PROCESSOR)).toThrow('ort-wasm-simd-threaded.mjs: 404');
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
