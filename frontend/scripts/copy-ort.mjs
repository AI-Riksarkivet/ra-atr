// Serve ONNX Runtime's WebAssembly builds from this site (static/ort/<version>/), the files of the installed
// onnxruntime-web, instead of a CDN whose version can drift from package.json. Runs before dev and build.
// The version is in the path (vite.config.ts gives it to the code as __ORT_BASE__): the file names carry no
// hash, so behind a cache a new .mjs could otherwise meet an old .wasm after an upgrade.
//   jsep      the build `onnxruntime-web` loads: the layout, line and transcription workers (WASM provider)
//   asyncify  the build `onnxruntime-web/webgpu` loads: the MiniCPM-OCR worker and the page reader's worker
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'node_modules/onnxruntime-web/dist');
const { version } = JSON.parse(
	fs.readFileSync(path.join(root, 'node_modules/onnxruntime-web/package.json'), 'utf8'),
);
const all = path.join(root, 'static/ort');
const out = path.join(all, version);
// Only the installed version is shipped.
fs.rmSync(all, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const build of ['jsep', 'asyncify']) {
	for (const ext of ['mjs', 'wasm']) {
		const file = `ort-wasm-simd-threaded.${build}.${ext}`;
		fs.copyFileSync(path.join(dist, file), path.join(out, file));
	}
}
