/**
 * The pages that come with the app, to try it on before anything of one's own is opened. They are one volume, whose
 * pictures are fetched page by page, and they have been read already. What each of them is stands in `examples.json`,
 * beside the pictures. How to add one: tools/sample-reading/README.md.
 */
import type { Size } from '@ra-atr/document';
import { asset } from '$app/paths';
import { getLocale, type Locale } from '#lib/i18n.svelte.ts';
import examples from '../../../static/examples/examples.json' with { type: 'json' };
import type { KeptScan } from './shelf.ts';

/** The volume of them. */
export const EXAMPLES_ID = 'examples';

/** A text in each of the app's languages. */
type Told = Readonly<Record<Locale, string>>;

interface Link {
	text: string;
	href: string;
}

export interface Example {
	/** Its files are named so (`static/examples`). */
	name: string;
	size: Size;
	title: Told;
	/** What one looks at. */
	about: Told;
	/** Something that this page is good to try. */
	try: Told;
	/** Whose it is, in its owner's words, and where it is published. */
	source?: Link;
	/** On what terms it is here. */
	terms: Link;
}

/** In the order of the volume's pages, which go by their number: a new one is added at the end. */
export const EXAMPLES: readonly Example[] = examples.pages;

/** The one with that page number, which begin at 1; undefined where the app has none. */
const example = (number: number): Example | undefined => EXAMPLES[number - 1];

/** What the pages of that number are, for one of this volume's; undefined where the app has none. */
export const exampleTitle = (number: number): string | undefined =>
	example(number)?.title[getLocale()];

/** Their files lie beside the one that tells of them. */
const fileAt = (path: string): string =>
	asset('examples/examples.json').replace('examples.json', path);

/** Where its small picture is; undefined where the app has none. */
export function exampleThumbUrl(number: number): string | undefined {
	const { name } = example(number) ?? {};
	return name && fileAt(`small/${name}.jpg`);
}

/** Where its picture is; undefined where the app has none. */
export function exampleUrl(number: number): string | undefined {
	const { name } = example(number) ?? {};
	return name && fileAt(`${name}.jpg`);
}

/** Its picture; null where the app has none. */
export async function fetchExample(number: number): Promise<Blob | null> {
	const url = exampleUrl(number);
	const answer = url && (await fetch(url));
	return answer && answer.ok ? answer.blob() : null;
}

/** A scan as it is kept, but for what says which one it is. */
export type ExampleReading = Omit<KeptScan, 'volumeId' | 'pageNumber' | 'name'>;

/** `Looked.at` is a list of plain numbers in the files; `Made.at` is a time. */
export const readingIn = (file: string): ExampleReading =>
	JSON.parse(file, (key, value) =>
		key === 'at' && Array.isArray(value) ? Float32Array.from(value as number[]) : value,
	) as ExampleReading;

/** So long after it failed a text is asked for again, in milliseconds. */
const AGAIN = 400;

/**
 * What was read on it, with nothing corrected; null where that cannot be had. It is asked for twice: a page that is left
 * or loaded anew has its requests broken off, and its examples would be kept as unread for good. It never gets so far as
 * the second.
 */
export async function fetchReading({ name }: Example): Promise<ExampleReading | null> {
	const ask = (): Promise<Response> => fetch(fileAt(`${name}.json`));
	try {
		const answer = await ask().catch(async () => {
			await new Promise((done) => setTimeout(done, AGAIN));
			return ask();
		});
		return answer.ok ? readingIn(await answer.text()) : null;
	} catch {
		return null;
	}
}
