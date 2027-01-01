import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * The first page is there at once because of what it does not wait for: what draws a page, reads one or opens a PDF is
 * fetched by an `import()` when it is needed. One plain `import` of it, in any file that the first page takes in, is
 * enough to have it fetched before anything is shown.
 */
const START = ['src/hooks.client.ts', 'src/routes/+layout.svelte', 'src/routes/+page.svelte'];
/** What may come with it. To add something here is to have everybody wait for it. */
const LIGHT = [
	'$app',
	'@lucide/svelte',
	'@tauri-apps/api',
	'@ui-kit/core',
	// The kit's menus are made of it, and come with the top bar.
	'bits-ui',
	'fflate',
	'svelte',
];

/** A type is gone when the app is built. */
const TAKES_IN = /^[ \t]*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?'([^']+)'/gm;

const packageAt = (root: string) =>
	JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
		exports: Record<string, string>;
		imports: Record<string, string>;
	};

/** The file that is meant by a name in a file; null where it is in a package that is not ours. */
function fileOf(name: string, from: string): string | null {
	const [, own, door = ''] = /^@ra-atr\/([^/]+)(.*)$/.exec(name) ?? [];
	if (own) {
		const root = join('../packages', own);
		return join(root, packageAt(root).exports[`.${door}`]!);
	}
	if (!/^[.#]/.test(name)) return null;
	const root = /^\.\.\/packages\/[^/]+/.exec(from)?.[0] ?? '.';
	const path = name.startsWith('#lib/')
		? join(root, packageAt(root).imports['#lib/*']!.replace('*', name.slice('#lib/'.length)))
		: join(dirname(from), name);
	return existsSync(path) ? path : `${path}.ts`;
}

it('the first page takes in nothing heavy', () => {
	/** Each package that is not ours, with the way from the start to it. */
	const others = new Map<string, string>();
	const seen = new Set<string>();
	const follow = (file: string, way: readonly string[]): void => {
		if (seen.has(file)) return;
		seen.add(file);
		for (const [, name] of readFileSync(file, 'utf8').matchAll(TAKES_IN)) {
			const next = fileOf(name!, file);
			if (next) follow(next, [...way, file]);
			else if (!others.has(name!)) others.set(name!, [...way, file].join(' > '));
		}
	};
	for (const file of START) follow(file, []);
	expect(seen.size).toBeGreaterThan(150);
	const heavy = [...others].filter(
		([name]) => !LIGHT.some((light) => name === light || name.startsWith(`${light}/`)),
	);
	expect(heavy).toEqual([]);
	// The button for the tour is there, and nothing else of it.
	expect([...seen].filter((file) => file.includes('/tour/'))).toEqual([
		'src/lib/tour/tour.svelte.ts',
	]);
});
