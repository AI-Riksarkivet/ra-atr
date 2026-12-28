/** The build of the ONNX Runtime that knows no graphics card: `onnxruntime-web/wasm` asks for this one, and only for it. */
export const FOR_THE_PROCESSOR = 'ort-wasm-simd-threaded';
const WITH_ASYNCIFY = `${FOR_THE_PROCESSOR}.asyncify`;
const WITH_JSPI = `${FOR_THE_PROCESSOR}.jspi`;

/**
 * The builds that scripts/copy-runtimes.mjs puts on this site, or into the desktop app for the `system` that Tauri
 * names. The app's window is a Chromium on Windows only: elsewhere it would never ask for the one with JSPI, which is a
 * tenth of the whole program.
 */
export const buildsFor = (system: string | undefined): string[] => [
	FOR_THE_PROCESSOR,
	WITH_ASYNCIFY,
	...(system === 'darwin' || system === 'linux' ? [] : [WITH_JSPI]),
];

/**
 * The build that works on the graphics card, of the two that there are.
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
	return isChromium && 'Suspending' in WebAssembly ? WITH_JSPI : WITH_ASYNCIFY;
}

/**
 * Where the files of a build are, in the folder `base`, for `ort.env.wasm.wasmPaths`. The script that asks for those of
 * the two builds for the graphics card, `onnxruntime-web/webgpu`, is the same for both.
 */
export function ortFiles(base: string, build = ortBuild()): { mjs: string; wasm: string } {
	const mjs = `${base}${build}.mjs`;
	const wasm = `${base}${build}.wasm`;
	// The name that the desktop app's window has for the app's own files on Windows.
	const isOnWindows = globalThis.location?.hostname === 'tauri.localhost';
	return { mjs: isOnWindows ? inHand(mjs) : mjs, wasm };
}

/**
 * The script itself, behind an address that asks nobody for it.
 *
 * The runtime works in a worker, and starts its threads as workers of the same script. In the desktop app's window on
 * Windows, a worker within a worker never gets a script from the app, and the runtime waits for its threads without an
 * end (https://github.com/tauri-apps/tauri/issues/15755). What this worker asks for itself, it gets.
 */
function inHand(script: string): string {
	const request = new XMLHttpRequest();
	// Not later: the runtime has to know its files before it is asked for anything. Only a worker may wait like this.
	request.open('GET', script, false);
	request.send();
	if (request.status !== 200) throw new Error(`${script}: ${request.status}`);
	return URL.createObjectURL(new Blob([request.responseText], { type: 'text/javascript' }));
}
