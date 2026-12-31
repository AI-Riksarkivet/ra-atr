import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createIdResolver, type Plugin } from 'vite';

/** Where the built site has them, beside those of what lies in static/ as it is. */
const FILE = 'licences/bundled.txt';

/** The licences of packages that come without one: `<name>.txt`, and `crates/<repository>.txt` for those of Rust. */
const BY_HAND = join(import.meta.dirname, '../licences');
const REPOSITORY = join(import.meta.dirname, '../../..');

const HEAD = `What is in the site of ra-atr, and under which terms: first ra-atr itself and the source that was copied into it, then each
package that the build has put into the site. In the desktop app the packages of its Rust program are among them.`;

const RULE = '='.repeat(80);

const read = (path: string): string =>
	readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/^\n+/, '').trimEnd();

/** The folder of the package that a file belongs to; undefined for the app's own files. */
export const packageOf = (file: string): string | undefined =>
	/^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+(?=[\\/])/.exec(file)?.[0];

/** A package as a list of terms has it. */
export interface Terms {
	name: string;
	text: string;
}

/** Its own licence, what it says of source copied into it, or what we have. */
function textIn(folder: string, name: string, byHand: string): string {
	const own = readdirSync(folder)
		.filter((file) => /^(licen[cs]e|copying|copyright|notice|unlicense|third_party)/i.test(file))
		.toSorted()
		.map((file) => join(folder, file))
		.filter((file) => statSync(file).isFile());
	try {
		return (own.length > 0 ? own : [byHand]).map(read).join('\n\n');
	} catch (cause) {
		const what = `${name} is part of the app and has no licence file: put its terms into ${byHand}`;
		throw new Error(what, { cause });
	}
}

function termsOf(folder: string): Terms {
	const about = JSON.parse(read(join(folder, 'package.json'))) as { name: string; version: string };
	const byHand = join(BY_HAND, `${about.name.replaceAll('/', '-')}.txt`);
	return {
		name: `${about.name} ${about.version}`,
		text: textIn(folder, about.name, byHand),
	};
}

/** What `cargo metadata` says, as far as it is of use here. */
export interface CargoMetadata {
	packages: {
		id: string;
		name: string;
		version: string;
		repository: string | null;
		manifest_path: string;
		targets: { kind: string[] }[];
	}[];
	resolve: {
		root: string;
		nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[];
	};
}

/** The packages that become part of the program: neither those that only build it, nor those that only test it. */
export function cratesIn({ packages, resolve }: CargoMetadata): Terms[] {
	const known = new Map(packages.map((each) => [each.id, each]));
	const needs = new Map(resolve.nodes.map(({ id, deps }) => [id, deps]));
	// It grows while it is gone through.
	const found = new Set([resolve.root]);
	for (const id of found)
		for (const { pkg, dep_kinds: kinds } of needs.get(id) ?? []) {
			const isMacro = known.get(pkg)!.targets.some(({ kind }) => kind.includes('proc-macro'));
			if (!isMacro && kinds.some(({ kind }) => kind === null)) found.add(pkg);
		}
	found.delete(resolve.root);
	return Array.from(found, (id) => {
		const { name, version, repository, manifest_path: manifest } = known.get(id)!;
		const family = repository ? basename(repository, '.git') : name;
		const byHand = join(BY_HAND, 'crates', `${family}.txt`);
		return { name: `${name} ${version} (Rust)`, text: textIn(dirname(manifest), name, byHand) };
	});
}

/** Those of the desktop app that Tauri builds just now, for the system that it says; none in a build of the site. */
function crates(): Terms[] {
	const { TAURI_ENV_TARGET_TRIPLE: target } = process.env;
	if (!target) return [];
	// One app for both kinds of Macs has what either needs.
	const targets = target.startsWith('universal')
		? ['aarch64-apple-darwin', 'x86_64-apple-darwin']
		: [target];
	return targets.flatMap((each) => {
		const asked = ['metadata', '--format-version', '1', '--locked', '--filter-platform', each];
		const said = execFileSync('cargo', asked, {
			cwd: join(import.meta.dirname, '../src-tauri'),
			encoding: 'utf8',
			maxBuffer: 2 ** 28,
		});
		return cratesIn(JSON.parse(said) as CargoMetadata);
	});
}

/** All of them in one text. Packages with the very same terms share them. */
export function licenceText(folders: Iterable<string>, others: readonly Terms[] = []): string {
	const named = new Map<string, Set<string>>();
	for (const { name, text } of [...Array.from(folders, termsOf), ...others])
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
 * Writes the licence texts of every package that the build puts into the site or the desktop app, and stops the build where one has none.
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
				this.emitFile({ type: 'asset', fileName: FILE, source: licenceText(folders, crates()) });
			},
		},
	};
}
