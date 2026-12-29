/** Volumes of any library that publishes its pictures by IIIF: what their manifests say, of version 2 and of version 3. */
import type { Part, Size } from '@ra-atr/document';

/** Where a page's picture is had from. */
export interface PictureSource {
	/** The whole picture. */
	readonly image: string;
	/** The address of a server that cuts and scales it, where there is one. */
	readonly service?: string;
	/** Its word for the largest size: the third version of such servers knows no `full`, and the first ones no `max`. */
	readonly largest?: 'full' | 'max';
}

export interface LibraryVolume {
	/** Where its manifest is. */
	readonly address: string;
	readonly title: string;
	/** What may be done with the pictures, as an address: `https://creativecommons.org/licenses/by-nc/4.0/`. */
	readonly rights?: string;
	/** What the library wants to have said beside them. */
	readonly credit?: string;
	/** One a picture, in their order. */
	readonly pages: readonly (PictureSource & {
		readonly number: number;
		/** What the library calls it: `f. 1r`. */
		readonly label?: string;
		readonly size?: Size;
	})[];
}

/** Why a volume cannot be opened: no answer that a page may read, something else than a manifest, or one with no pictures. */
export type LibraryProblem = 'away' | 'notManifest' | 'none';

export class LibraryError extends Error {
	readonly problem: LibraryProblem;
	/** The library's own name on the web. */
	readonly host: string;

	constructor(problem: LibraryProblem, address: string, options?: ErrorOptions) {
		super(`The manifest is ${problem}: ${address}`, options);
		this.name = 'LibraryError';
		this.problem = problem;
		this.host = new URL(address).host;
	}
}

type Json = Readonly<Record<string, unknown>>;

const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null;
/** Many things may stand alone or in a list. */
const listOf = (value: unknown): readonly Json[] => [value].flat().filter(isJson);

/** An address of the web, or none: it comes from elsewhere, and pages are shown by it. */
export function webAddress(value: unknown): string | undefined {
	if (typeof value !== 'string' || !URL.canParse(value)) return undefined;
	const url = new URL(value);
	// A page that came over https gets nothing over http, and most libraries answer to both.
	if (url.protocol === 'http:') url.protocol = 'https:';
	return url.protocol === 'https:' ? url.href : undefined;
}

const idOf = (thing: Json): string | undefined => webAddress(thing.id ?? thing['@id']);

/** Words without the tags that a manifest may have in them. */
const plain = (words: string): string =>
	words
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Words of a manifest, in that language where it has them: `{ sv: ['…'] }`, `'…'`, `{ '@value': '…' }`, or a list of the last two. */
function wordsOf(value: unknown, language: string): string | undefined {
	const all = [value].flat().filter(Boolean);
	// The second version has a list of them, each with its language.
	const found: unknown =
		all.find((words) => isJson(words) && words['@language'] === language) ?? all[0];
	if (typeof found === 'string') return plain(found) || undefined;
	if (!isJson(found)) return undefined;
	if ('@value' in found) return wordsOf(found['@value'], language);
	return wordsOf(found[language] ?? found.en ?? Object.values(found)[0], language);
}

const sizeOf = ({ width, height }: Json): Size | undefined =>
	typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0
		? { width, height }
		: undefined;

/** The server of a picture. One of level 0 has a few sizes made beforehand, and cuts nothing. */
function serviceOf(picture: Json): Pick<PictureSource, 'service' | 'largest'> {
	const able = listOf(picture.service).find(
		({ profile }) => !/level0/.test(JSON.stringify(profile ?? '')),
	);
	const service = able && idOf(able)?.replace(/\/$/, '');
	if (!service) return {};
	const isThird = able.type === 'ImageService3' || /image\/3/.test(JSON.stringify(able));
	return { service, largest: isThird ? 'max' : 'full' };
}

/** The picture of a page: the first, where the library offers a choice of several. */
function pictureOn(canvas: Json): Json | undefined {
	const [three] = listOf(canvas.items).flatMap(({ items }) => listOf(items));
	const [two] = listOf(canvas.images);
	const [shown] = listOf(three?.body ?? two?.resource);
	const [chosen] = listOf(shown?.items ?? shown?.default);
	return chosen ?? shown;
}

/** What a manifest says of a volume; null when it is something else. */
export function libraryVolumeOf(
	address: string,
	manifest: unknown,
	language = 'en',
): LibraryVolume | null {
	if (!isJson(manifest)) return null;
	const [sequence] = listOf(manifest.sequences);
	const canvases = manifest.type === 'Manifest' ? manifest.items : sequence?.canvases;
	if (!Array.isArray(canvases)) return null;
	const [statement] = listOf(manifest.requiredStatement);
	const [license] = [manifest.rights ?? manifest.license].flat();
	return {
		address,
		title: wordsOf(manifest.label, language) ?? new URL(address).host,
		rights: webAddress(license),
		credit: wordsOf(statement?.value, language) ?? wordsOf(manifest.attribution, language),
		pages: listOf(canvases).flatMap((canvas, i) => {
			const picture = pictureOn(canvas);
			const named = picture && idOf(picture);
			if (!named) return [];
			const server = serviceOf(picture);
			const { service, largest } = server;
			// Some manifests name only the server, at whose address there is no picture.
			const isServer = named.replace(/\/$/, '') === service;
			const image = isServer ? `${service}/full/${largest}/0/default.jpg` : named;
			const label = wordsOf(canvas.label, language);
			const size = sizeOf(picture) ?? sizeOf(canvas);
			return [{ number: i + 1, label, size, image, ...server }];
		}),
	};
}

/** Whether `text` is an address of the web and nothing else. */
export const isWebAddress = (text: string): boolean => /^https?:\/\/\S+$/i.test(text.trim());

/** The manifest's address in what a person has copied: itself, or that of a viewer that shows it. */
export function manifestIn(text: string): string | undefined {
	const address = webAddress(text.trim());
	const said = address && new URL(address).searchParams;
	return (said && webAddress(said.get('manifest') ?? said.get('iiif-content'))) || address;
}

/** How long to wait for a manifest: a large volume's is some megabytes, and made when it is asked for. */
const PATIENCE = 30_000;

/** The volume at the address of a manifest. Rejects with a `LibraryError` when there is none, or no answer. */
export async function findLibraryVolume(text: string, language?: string): Promise<LibraryVolume> {
	const address = manifestIn(text);
	if (!address) throw new TypeError('It is no address of the web');
	const signal = AbortSignal.timeout(PATIENCE);
	// A browser does not say whether the library was silent or forbids that other pages read what it answers.
	const res = await fetch(address, { signal }).catch((cause: unknown) => {
		throw new LibraryError('away', address, { cause });
	});
	if (res.status >= 500 || res.status === 429) throw new LibraryError('away', address);
	const manifest: unknown = res.ok ? await res.json().catch(() => null) : null;
	const volume = libraryVolumeOf(address, manifest, language);
	if (!volume) throw new LibraryError('notManifest', address);
	if (volume.pages.length === 0) throw new LibraryError('none', address);
	return volume;
}

/** Where the picture is, or a part of it, which only a server can give; null where there is none. */
export function pictureAddress(
	{ image, service, largest = 'full' }: PictureSource,
	part?: Part,
): string | null {
	if (!part) return image;
	if (!service) return null;
	const { rect, turn } = part;
	const region = [rect.x, rect.y, rect.w, rect.h].join(',');
	return `${service}/${region}/${largest}/${turn}/default.jpg`;
}

/** Where a small copy is, `height` pixels high; the whole picture where nothing scales it. */
export const smallAddress = ({ image, service }: PictureSource, height: number): string =>
	service ? `${service}/full/,${height}/0/default.jpg` : image;
