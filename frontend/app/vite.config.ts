/// <reference types="vitest/config" />
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { uiKit } from '@ui-kit/core/vite';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defaultClientConditions, defineConfig, type Connect, type Plugin } from 'vite';
import { licences } from './scripts/licences.ts';
import { policyHeader } from './scripts/policy-header.ts';
import { APPEARANCE } from './src/lib/appearance-options.ts';

/** The workspace: the packages beside this app are part of its sources. */
const WORKSPACE = fileURLToPath(new URL('..', import.meta.url));

/** Where scripts/copy-runtimes.mjs puts what a package fetches while it runs: a folder named by the installed version. */
const runtimeBase = (name: string, packageName: string): string => {
	const about = new URL(`./node_modules/${packageName}/package.json`, import.meta.url);
	return JSON.stringify(`/${name}/${JSON.parse(readFileSync(about, 'utf8')).version}/`);
};

const { version } = JSON.parse(
	readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

/**
 * The commit that is built, with a `+` where something was changed since: from whoever builds the image, whose build has
 * no repository, or from the repository. Empty where neither says.
 */
function commit(): string {
	if (process.env.VCS_REF) return process.env.VCS_REF;
	const asked = ['describe', '--always', '--dirty=+', '--exclude=*'];
	const { stdout, status } = spawnSync('git', asked, { cwd: WORKSPACE, encoding: 'utf8' });
	return status === 0 ? stdout.trim() : '';
}

/**
 * Cross-origin isolation for every response of the dev and preview servers: WebAssembly threads need it.
 * Vite's `server.headers` does not reach the files in static/, which SvelteKit sends itself, and the ONNX
 * Runtime's thread script is one of those: without the headers an isolated page refuses it.
 */
function crossOriginIsolation(): Plugin {
	const isolate =
		(embedder: 'require-corp' | 'credentialless'): Connect.NextHandleFunction =>
		(_req, res, next) => {
			res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
			res.setHeader('Cross-Origin-Embedder-Policy', embedder);
			next();
		};
	return {
		name: 'cross-origin-isolation',
		// WebKit knows no other, and the desktop app shows this server's pages, too.
		configureServer: (server) => void server.middlewares.use(isolate('require-corp')),
		// As the built app is published (`.docker/nginx.conf`), so that the browser tests run under its policy, too.
		configurePreviewServer(server) {
			const page = readFileSync(new URL('./build/index.html', import.meta.url), 'utf8');
			const policy = policyHeader(page);
			server.middlewares.use(isolate('credentialless'));
			// SvelteKit's preview knows the page by its addresses only; a static host gives the file, too.
			server.middlewares.use((req, _res, next) => {
				req.url = req.url?.replace(/^\/index\.html(?=$|\?)/, '/');
				next();
			});
			server.middlewares.use((_req, res, next) => {
				res.setHeader('Content-Security-Policy', policy);
				next();
			});
		},
	};
}

/**
 * What may run on the page, and whom it may ask. SvelteKit puts it into the page with the hash of its own script; the
 * web server sends the same with every file (scripts/policy-header.ts), since a worker goes by what came with its script.
 *
 * - Pictures and answers come from any address: a person names the library, the archive or the model server.
 * - `wasm-unsafe-eval` lets WebAssembly compile, and nothing else.
 * - Styles are written on the elements themselves all over the app, and pdf.js writes the fonts of a PDF into the page.
 */
const POLICY: NonNullable<Parameters<typeof sveltekit>[0]>['csp'] = {
	directives: {
		'default-src': ['self'],
		'script-src': ['self', 'wasm-unsafe-eval'],
		'style-src': ['self', 'unsafe-inline'],
		'img-src': ['self', 'blob:', 'data:', 'https:', 'http:'],
		'font-src': ['self', 'data:'],
		'connect-src': ['self', 'blob:', 'https:', 'http:'],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['none'],
	},
};

const terms = licences();

export default defineConfig({
	plugins: [
		// First, so that its headers are set before SvelteKit answers.
		crossOriginIsolation(),
		// The design system: its components compiled by this build, and /appearance-boot.js, which app.html loads
		// before the first paint.
		uiKit(APPEARANCE),
		tailwindcss(),
		sveltekit({
			compilerOptions: { experimental: { async: true } },
			// One page answers every address, and the router in the browser takes it from there.
			adapter: adapter({ fallback: 'index.html' }),
			// The desktop app has its own (src-tauri/tauri.conf.json), and Tauri says when it is the one that is built.
			csp: process.env.TAURI_ENV_PLATFORM ? undefined : POLICY,
		}),
		terms.page,
	],
	define: {
		__APP_VERSION__: JSON.stringify(version),
		__APP_COMMIT__: JSON.stringify(commit()),
		__ORT_BASE__: runtimeBase('ort', 'onnxruntime-web'),
		__PDF_BASE__: runtimeBase('pdf', 'pdfjs-dist'),
	},
	resolve: {
		// The ONNX Runtime without its WebAssembly files: with them, the build would hold those (44 MB) twice.
		conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
	},
	worker: {
		format: 'es',
		plugins: () => [terms.workers()],
		// Each is one file: what a part of a worker imports is asked for without the signature of a private Space, which
		// refuses it (lib/private-space.ts).
		rolldownOptions: { output: { codeSplitting: false } },
	},
	build: {
		modulePreload: {
			// The page asks for each part of the app before a script imports it. Vite leaves out one that needs no other,
			// but a private Space lets the page's requests through, and not a script's (lib/private-space.ts).
			resolveDependencies: (part, all) => (all.length > 0 ? all : [part]),
		},
	},
	test: {
		environment: './src/test-environment.ts',
		// The first test of a file has what it tests loaded, too. On a busy computer that alone took longer than the usual
		// five seconds.
		testTimeout: 20_000,
	},
	optimizeDeps: {
		exclude: ['onnxruntime-web'],
		// Only workers import it, so Vite would find it late and reload the page in the middle of the first visit.
		include: ['@huggingface/tokenizers'],
	},
	server: {
		proxy: {
			// With its slash: the app's own `/catalogue` is no part of it.
			'/catalog/': 'http://localhost:8000',
			'/transcriptions': 'http://localhost:8000',
			'/health': 'http://localhost:8000',
			'/debug': 'http://localhost:8000',
			'/gpu': {
				target: process.env.GPU_SERVER_URL || 'http://localhost:8080',
				changeOrigin: true,
				secure: false,
				rewrite: (path: string) => path.replace(/^\/gpu/, ''),
			},
		},
		fs: { allow: [WORKSPACE] },
		watch: {
			ignored: ['**/target/**', '**/models/**', '**/.venv/**', '**/.export-venv/**'],
		},
	},
});
