import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * What fetches a tool names its version: a developer's computer, the images, the checks in a container. They are bumped
 * apart, and each goes on working by itself when the others have another version.
 */
const root = '../../';
const read = (path: string): string => readFileSync(root + path, 'utf8');
const { packageManager } = JSON.parse(readFileSync('../package.json', 'utf8')) as {
	packageManager: string;
};

const tools = new Map(
	[...read('mise.toml').matchAll(/^(\w+) = "(.+)"/gm)].map(([, name, version]) => [name, version]),
);
const { engineVersion } = JSON.parse(read('dagger.json')) as { engineVersion: string };

it.each([
	'.dagger/main.go',
	...readdirSync(`${root}.docker`)
		.filter((name) => name.endsWith('.dockerfile'))
		.map((name) => `.docker/${name}`),
])('has the bun of the frontend in %s', (path) => {
	const named = [...read(path).matchAll(/oven\/bun:([\d.]+)/g)].map(([, version]) => version);
	expect(named).not.toEqual([]);
	for (const version of named) expect(`bun@${version}`).toBe(packageManager);
});

it('has the bun of the frontend on a developer’s computer', () => {
	expect(`bun@${tools.get('bun')}`).toBe(packageManager);
});

it('has the dagger that the checks in a container are written for', () => {
	expect(`v${tools.get('dagger')}`).toBe(engineVersion);
});
