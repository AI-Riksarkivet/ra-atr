import { expect, it } from 'vitest';
import { licenceText, packageOf } from '../../scripts/licences.ts';

it('knows which package a file of the build comes from', () => {
	expect(packageOf('/a/node_modules/.bun/x@1/node_modules/@scope/x/dist/index.js')).toBe(
		'/a/node_modules/.bun/x@1/node_modules/@scope/x',
	);
	expect(packageOf('C:\\a\\node_modules\\x\\index.js')).toBe('C:\\a\\node_modules\\x');
	expect(packageOf('/a/app/src/routes/+page.svelte')).toBeUndefined();
});

it('has the terms of ra-atr first, and those of each package once', () => {
	const [head, ...parts] = licenceText([
		'node_modules/svelte',
		'node_modules/onnxruntime-web',
		'node_modules/@opentelemetry/resources',
		'node_modules/@opentelemetry/core',
	]).split(/^={80}\n([^=]+)\n={80}$/m);
	expect(head).toMatch(/^\uFEFFWhat is in the site/);
	const terms = new Map(parts.flatMap((part, at) => (at % 2 ? [] : [[part, parts[at + 1]!]])));
	expect([...terms.keys()].map((names) => names.replace(/ [\d.]+$/gm, ''))).toEqual([
		'ra-atr',
		'@opentelemetry/core\n@opentelemetry/resources',
		'onnxruntime-web',
		'svelte',
	]);
	expect(terms.get('ra-atr')).toContain('Baby UI');
	// This one comes without a licence file of its own.
	expect([...terms].find(([names]) => names.startsWith('onnx'))?.[1]).toContain('Microsoft');
});

it('refuses a package that says nothing of its terms', () => {
	expect(() => licenceText(['node_modules/gsap'])).toThrow('gsap is part of the site');
});
