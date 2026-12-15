// Serve ONNX Runtime's WebAssembly builds from this site (static/ort), the files of the installed
// onnxruntime-web, instead of a CDN whose version can drift from package.json. Runs before dev and build.
//   jsep      the build `onnxruntime-web` loads: the layout, line and transcription workers (WASM provider)
//   asyncify  the build `onnxruntime-web/webgpu` loads: the page reader's worker
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'node_modules/onnxruntime-web/dist');
const out = path.join(root, 'static/ort');
fs.mkdirSync(out, { recursive: true });
for (const build of ['jsep', 'asyncify']) {
	for (const ext of ['mjs', 'wasm']) {
		const file = `ort-wasm-simd-threaded.${build}.${ext}`;
		fs.copyFileSync(path.join(dist, file), path.join(out, file));
	}
}
