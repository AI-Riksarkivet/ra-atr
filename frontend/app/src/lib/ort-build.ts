/**
 * The build of the ONNX Runtime that works on the graphics card, of the two that scripts/copy-runtimes.mjs puts on
 * this site.
 *
 * Its WebAssembly has to wait for the card. In one build the browser does the waiting (JSPI, JavaScript Promise
 * Integration). The code of the other is made so that it can leave itself in the middle and find back (Asyncify), which
 * makes all of it larger and slower: it needs half as long again to give the card the work of a page reader's step.
 *
 * Both give the same numbers. JSPI was tried in Chromium only (Chrome, Edge, the desktop app on Windows): another browser
 * that has it gets the build that was tried there.
 */
export function ortBuild(): string {
	const { userAgentData } = navigator as Navigator & {
		userAgentData?: { brands: readonly { brand: string }[] };
	};
	const isChromium = userAgentData?.brands.some(({ brand }) => brand === 'Chromium');
	return `ort-wasm-simd-threaded.${isChromium && 'Suspending' in WebAssembly ? 'jspi' : 'asyncify'}`;
}

/**
 * Where its files are, in the folder `base`, for `ort.env.wasm.wasmPaths`. The script that asks for them,
 * `onnxruntime-web/webgpu`, is that of both builds.
 */
export const ortFiles = (base: string): { mjs: string; wasm: string } => {
	const file = `${base}${ortBuild()}`;
	return { mjs: `${file}.mjs`, wasm: `${file}.wasm` };
};
