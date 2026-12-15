import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import wasm from 'vite-plugin-wasm';

// Where scripts/copy-ort.mjs puts the ONNX Runtime's WebAssembly files: a folder named by the installed version.
const ortVersion: string = JSON.parse(
	readFileSync(new URL('./node_modules/onnxruntime-web/package.json', import.meta.url), 'utf8'),
).version;

export default defineConfig({
	plugins: [tailwindcss(), sveltekit(), wasm()],
	define: {
		__ORT_BASE__: JSON.stringify(`/ort/${ortVersion}/`),
	},
	worker: {
		plugins: () => [wasm()],
	},
	ssr: {
		noExternal: ['svelte-sonner', 'mode-watcher', 'svelte-toolbelt'],
	},
	optimizeDeps: {
		exclude: ['onnxruntime-web'],
	},
	server: {
		headers: {
			'Cross-Origin-Opener-Policy': 'same-origin',
			'Cross-Origin-Embedder-Policy': 'require-corp',
		},
		proxy: {
			'/catalog': 'http://localhost:8000',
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
		watch: {
			ignored: ['**/target/**', '**/models/**', '**/.venv/**', '**/.export-venv/**'],
		},
	},
});
