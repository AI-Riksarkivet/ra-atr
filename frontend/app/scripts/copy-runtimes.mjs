// Serve what the app's libraries fetch while they run from this site, as files of the installed packages, instead of
// from a CDN whose version can drift from package.json. Runs before dev and build.
// The version is in the path (vite.config.ts gives it to the code): the file names carry no hash, so behind a cache a
// new script could otherwise meet an old .wasm after an upgrade.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildsFor } from '../src/lib/ort-build.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Copies them from the package to static/<name>/<version>/, and removes every other version. */
function copy(name, packageName, files) {
	const from = path.join(root, 'node_modules', packageName);
	const { version } = JSON.parse(fs.readFileSync(path.join(from, 'package.json'), 'utf8'));
	const all = path.join(root, 'static', name);
	const to = path.join(all, version);
	fs.rmSync(all, { recursive: true, force: true });
	for (const [file, as = path.basename(file)] of files)
		fs.cpSync(path.join(from, file), path.join(to, as), { recursive: true });
}

// ONNX Runtime's WebAssembly builds.
//   (plain)    the build `onnxruntime-web/wasm` loads, for the processor alone: the workers that find pages, regions
//              and lines, and the one that reads lines with a TrOCR model
//   .jspi      for the graphics card: the MiniCPM-OCR worker and the page reader's worker, in Chrome and Edge
//   .asyncify  the same for the browsers in which that one was not tried (src/lib/ort-build.ts)
// Tauri tells its build commands for which system the desktop app is. An app that is only tried takes its pages from the
// development server, which a browser may open too.
const { TAURI_ENV_PLATFORM: system, TAURI_ENV_DEBUG: isTried } = process.env;
copy(
	'ort',
	'onnxruntime-web',
	buildsFor(isTried ? undefined : system).flatMap((build) =>
		['mjs', 'wasm'].map((ending) => [`dist/${build}.${ending}`]),
	),
);

// pdf.js: the workers that read a PDF and draw its pages, what they unpack pictures with, and the fonts, letter tables
// and colours that a PDF may count on every reader to have, each with its licence. The build for older browsers: the
// newest methods of the language are not in the web view of every computer.
copy('pdf', 'pdfjs-dist', [
	['LICENSE'],
	['legacy/build/pdf.worker.min.mjs'],
	['legacy/build/pdf.renderer.min.mjs'],
	...[
		'jbig2.wasm',
		'jbig2_nowasm_fallback.js',
		'openjpeg.wasm',
		'openjpeg_nowasm_fallback.js',
		'qcms_bg.wasm',
		...['JBIG2', 'OPENJPEG', 'QCMS'].flatMap((name) => [
			`LICENSE_${name}`,
			`LICENSE_PDFJS_${name}`,
		]),
	].map((name) => [`wasm/${name}`, `wasm/${name}`]),
	// Not the four that stand in for Arial and Helvetica: they are under the GNU General Public License, and on a computer
	// that has neither, its own sans serif does.
	...['Fixed', 'FixedBold', 'FixedItalic', 'FixedBoldItalic']
		.flatMap((name) => [name, name.replace('Fixed', 'Serif')])
		.concat('Symbol', 'Dingbats')
		.map((name) => `Foxit${name}.pfb`)
		.concat('LICENSE_FOXIT')
		.map((name) => [`standard_fonts/${name}`, `fonts/${name}`]),
	['cmaps', 'cmaps'],
	['iccs', 'iccs'],
]);
