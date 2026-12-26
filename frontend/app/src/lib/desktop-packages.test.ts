import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * The page's half of Tauri and of its plugins is a package, the program's half a crate, and Tauri builds nothing of two
 * halves that do not belong together. They are updated apart, and a change of the packages alone starts no build of the
 * desktop app that would tell.
 */
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

const crates = new Map(
	[...read('../../src-tauri/Cargo.lock').matchAll(/^name = "(.+)"\nversion = "(.+)"$/gm)].map(
		([, name, version]) => [name, version] as const,
	),
);
const versionOf = (name: string): string =>
	(JSON.parse(read(`../../node_modules/${name}/package.json`)) as { version: string }).version;
const { dependencies } = JSON.parse(read('../../package.json')) as { dependencies: object };
const plugins = Object.keys(dependencies).flatMap(
	(name) => /^@tauri-apps\/(plugin-.+)$/.exec(name)?.[1] ?? [],
);

/** 2.13 of 2.13.1. */
const release = (version = ''): string => version.split('.', 2).join('.');

it.each(['api', 'cli'])('has the same release of Tauri on both sides: %s', (name) => {
	expect(release(versionOf(`@tauri-apps/${name}`))).toBe(release(crates.get('tauri')));
});

it.each(plugins)('has the same version of a plugin on both sides: %s', (name) => {
	expect(versionOf(`@tauri-apps/${name}`)).toBe(crates.get(`tauri-${name}`));
});
