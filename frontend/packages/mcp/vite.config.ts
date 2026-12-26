/// <reference types="vitest/config" />
/** Builds the app that a chat shows: one file, `dist/reader.html`, with everything in it. */
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
	root: at('view'),
	plugins: [svelte(), tailwindcss(), viteSingleFile()],
	resolve: {
		// The design system brings its own type. An app in a chat may not use it, and is given the chat's.
		alias: [{ find: /^@fontsource\/.*/, replacement: at('view/no-fonts.css') }],
	},
	build: {
		outDir: at('dist'),
		emptyOutDir: true,
		rolldownOptions: { input: at('view/reader.html') },
	},
	test: {
		root: at('.'),
		environment: './view/test-environment.ts',
		// Written with Svelte's runes, they have to be compiled too.
		server: { deps: { inline: [/bits-ui/, /svelte-toolbelt/, /runed/] } },
	},
});
