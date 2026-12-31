import { expect, it } from 'vitest';
import { cratesIn, licenceText, packageOf, type CargoMetadata } from '../../scripts/licences.ts';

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
	expect(() => licenceText(['node_modules/gsap'])).toThrow('gsap is part of the app');
});

it('takes of the Rust packages those that become part of the program', () => {
	// Folders of packages do for theirs: what counts is whether there is a licence in them.
	const crate = (name: string, folder: string, kind = 'lib', repository: string | null = null) => ({
		id: name,
		name,
		version: '1.0.0',
		repository,
		manifest_path: `node_modules/${folder}/Cargo.toml`,
		targets: [{ kind: [kind] }],
	});
	const needs = (id: string, ...all: [pkg: string, kind: string | null][]) => ({
		id,
		deps: all.map(([pkg, kind]) => ({ pkg, dep_kinds: [{ kind }] })),
	});
	const said: CargoMetadata = {
		packages: [
			crate('app', 'svelte'),
			crate('a', 'svelte'),
			crate('b', 'gsap', 'lib', 'https://github.com/madsmtm/objc2.git'),
			crate('builds', 'gsap'),
			crate('macro', 'gsap', 'proc-macro'),
			crate('of-builds', 'gsap'),
		],
		resolve: {
			root: 'app',
			nodes: [
				needs('app', ['a', null], ['builds', 'build'], ['macro', null]),
				needs('a', ['b', null], ['a', 'dev']),
				needs('builds', ['of-builds', null]),
			],
		},
	};
	const found = cratesIn(said);
	expect(found.map(({ name }) => name)).toEqual(['a 1.0.0 (Rust)', 'b 1.0.0 (Rust)']);
	expect(found[1]!.text).toContain('Mads Marquart');
	expect(licenceText([], found)).toContain('b 1.0.0 (Rust)');

	said.packages[2]!.repository = null;
	expect(() => cratesIn(said)).toThrow('b is part of the app and has no licence file');
});
