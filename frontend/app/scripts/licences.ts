import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createIdResolver, type Plugin } from 'vite';

/** Where the built site has them, beside those of what lies in static/ as it is. */
const FILE = 'licences/bundled.txt';

/** The licences of packages that come without one: `<name>.txt`. */
const BY_HAND = join(import.meta.dirname, '../licences');
const REPOSITORY = join(import.meta.dirname, '../../..');

const HEAD = `What is in the site of ra-atr, and under which terms: first ra-atr itself and the source that was copied into it, then each
package that the build has put into the site.`;

const RULE = '='.repeat(80);

const read = (path: string): string =>
	readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/^\n+/, '').trimEnd();

/** The folder of the package that a file belongs to; undefined for the app's own files. */
export const packageOf = (file: string): string | undefined =>
	/^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+(?=[\\/])/.exec(file)?.[0];

/** What a package is called, and its terms: its own licence, what it says of source copied into it, or what we have. */
function termsOf(folder: string): { name: string; text: string } {
	const about = JSON.parse(read(join(folder, 'package.json'))) as { name: string; version: string };
	const own = readdirSync(folder)
		.filter((file) => /^(licen[cs]e|copying|notice|third_party)/i.test(file))
		.toSorted()
		.map((file) => join(folder, file));
	const byHand = join(BY_HAND, `${about.name.replaceAll('/', '-')}.txt`);
	try {
		const text = (own.length > 0 ? own : [byHand]).map(read).join('\n\n');
		return { name: `${about.name} ${about.version}`, text };
	} catch (cause) {
		const what = `${about.name} is part of the site and has no licence file: put its terms into ${byHand}`;
		throw new Error(what, { cause });
	}
}

/** All of them in one text. Packages with the very same terms share them. */
export function licenceText(folders: Iterable<string>): string {
	const named = new Map<string, Set<string>>();
	for (const { name, text } of Array.from(folders, termsOf))
		named.set(text, (named.get(text) ?? new Set()).add(name));
	const packages = Array.from(named, ([text, names]) => ({
		names: [...names].toSorted().join('\n'),
		text,
	})).toSorted((a, b) => a.names.localeCompare(b.names, 'en'));
	const own = ['LICENSE', 'THIRD_PARTY.md'].map((file) => read(join(REPOSITORY, file)));
	const parts = [{ names: 'ra-atr', text: own.join('\n\n') }, ...packages];
	// The mark at the beginning says that it is UTF-8, which not every server does.
	return `\uFEFF${HEAD}\n${parts.map(({ names, text }) => `\n${RULE}\n${names}\n${RULE}\n\n${text}\n`).join('')}`;
}

/**
 * Writes the licence texts of every package that the build puts into the site, and stops the build where one has none.
 * Vite has the same as `build.license`, but leaves out the workers, the fonts and the styles, and passes over a package
 * without a text.
 *
 * `workers` is for the builds of the workers, which are over when that of the page writes the file.
 */
export function licences(): { page: Plugin; workers: () => Plugin } {
	const folders = new Set<string>();
	const found = (file: string): void => {
		const folder = packageOf(file.split('?', 1)[0]!);
		if (folder && !file.startsWith('\0')) folders.add(folder);
	};
	const collect: Plugin = {
		name: 'licences-found',
		apply: 'build',
		applyToEnvironment: ({ name }) => name === 'client',
		async generateBundle(_, bundle) {
			const { environment } = this;
			const resolve = createIdResolver(environment.getTopLevelConfig(), {
				conditions: ['style'],
				extensions: ['.css'],
				mainFields: ['style'],
				preferRelative: true,
			});
			// Tailwind puts what a file of styles imports into that file, and nothing says so afterwards.
			const styles = new Set<string>();
			const foundStyles = async (file: string): Promise<void> => {
				if (styles.has(file)) return;
				styles.add(file);
				found(file);
				for (const [, name] of read(file).matchAll(/^@import '([^']+)'/gm)) {
					const imported = await resolve(environment, name!, file);
					if (!imported) throw new Error(`${file} imports ${name}, which is not there`);
					await foundStyles(imported);
				}
			};
			for (const part of Object.values(bundle)) {
				if (part.type === 'chunk') {
					for (const [id, { renderedLength }] of Object.entries(part.modules)) {
						if (/^[^?\0]+\.css$/.test(id)) await foundStyles(id);
						// Of some packages nothing is left once the build has taken out what the app does not use.
						else if (renderedLength > 0) found(id);
					}
				} else part.originalFileNames.forEach((file) => found(join(environment.config.root, file)));
			}
		},
	};
	return {
		workers: () => collect,
		page: {
			...collect,
			name: 'licences',
			async generateBundle(...given) {
				await (collect.generateBundle as (...all: unknown[]) => Promise<void>).apply(this, given);
				this.emitFile({ type: 'asset', fileName: FILE, source: licenceText(folders) });
			},
		},
	};
}
