/**
 * The pages that come with the app, to try it on before anything of one's own is opened. They are one volume, whose
 * pictures are fetched page by page, and they have been read already (tools/sample-reading/README.md). Whose they are,
 * and on what terms they are here, is in THIRD_PARTY.md.
 */
import type { Size } from '@ra-atr/document';
import { asset } from '$app/paths';
import type { TranslationKey } from '#lib/i18n.svelte.ts';
import type { KeptScan } from './shelf.ts';

/** The volume of them. */
export const EXAMPLES_ID = 'examples';

export interface Example {
	/** Its files are named so (`static/examples`). */
	name:
		| 'letter-1882'
		| 'police-reports-1874'
		| 'moving-certificate-1773'
		| 'royal-letter'
		| 'ivan-the-terrible'
		| 'norwegian-letter';
	title: TranslationKey;
	size: Size;
	/** Whose it is, in its owner's words, and where it is published. */
	source?: { text: string; href: string };
}

const riksarkivet = (picture: string): string =>
	`https://sok.riksarkivet.se/bildvisning/${picture}`;

/** In the order of the volume's pages. */
export const EXAMPLES: readonly Example[] = [
	{
		name: 'letter-1882',
		title: 'examples.letter',
		size: { width: 1511, height: 2413 },
	},
	{
		name: 'police-reports-1874',
		title: 'examples.police',
		size: { width: 3200, height: 2570 },
		source: {
			text: 'Göteborgs poliskammare före 1900, Detektiva polisens rapportböcker, SE/GLA/12703/A II/6 (1874)',
			href: riksarkivet('30002027_00008'),
		},
	},
	{
		name: 'moving-certificate-1773',
		title: 'examples.moving',
		size: { width: 2200, height: 1758 },
		source: {
			text: 'Kroppa kyrkoarkiv, Bilagor till flyttningslängderna, SE/VA/13291/H II/1 (1772–1829)',
			href: riksarkivet('A0062408_00006'),
		},
	},
	{
		name: 'royal-letter',
		title: 'examples.royal',
		size: { width: 1745, height: 2600 },
		source: {
			text: 'Kungliga arkiv, Utgångna skrivelser, SE/RA/710003/02/002/a/K 74 (1592–1625, u.å.)',
			href: riksarkivet('A0073477_00025'),
		},
	},
	{
		name: 'ivan-the-terrible',
		title: 'examples.ivan',
		size: { width: 3200, height: 2145 },
		source: {
			text: 'Skoklostersamlingen, SE/RA/720795/I/01/001/In quarto/E 9010 (N:o 112)',
			href: riksarkivet('R0003364_00005'),
		},
	},
	{
		name: 'norwegian-letter',
		title: 'examples.norwegian',
		size: { width: 902, height: 1409 },
		source: {
			text: 'NorHand, Nasjonalbiblioteket (CC BY 4.0)',
			href: 'https://zenodo.org/records/10255840',
		},
	},
];

/** The one with that page number, which begin at 1; undefined where the app has none. */
const example = (number: number): Example | undefined => EXAMPLES[number - 1];

/** What the pages of that number are, for one of this volume's; undefined where the app has none. */
export const exampleTitle = (number: number): TranslationKey | undefined => example(number)?.title;

/** Where its small picture is; undefined where the app has none. */
export function exampleThumbUrl(number: number): string | undefined {
	const { name } = example(number) ?? {};
	return name && asset(`examples/small/${name}.jpg`);
}

/** Where its picture is; undefined where the app has none. */
export function exampleUrl(number: number): string | undefined {
	const { name } = example(number) ?? {};
	return name && asset(`examples/${name}.jpg`);
}

/** Its picture; null where the app has none. */
export async function fetchExample(number: number): Promise<Blob | null> {
	const url = exampleUrl(number);
	const answer = url && (await fetch(url));
	return answer && answer.ok ? answer.blob() : null;
}

/** A scan as it is kept, but for what says which one it is. */
export type ExampleReading = Omit<KeptScan, 'volumeId' | 'pageNumber' | 'name'>;

/** `Looked.at` is a list of plain numbers in the files. */
export const readingIn = (file: string): ExampleReading =>
	JSON.parse(file, (key, value) =>
		key === 'at' ? Float32Array.from(value as number[]) : value,
	) as ExampleReading;

/** What was read on it, with nothing corrected; null where that cannot be had. */
export async function fetchReading({ name }: Example): Promise<ExampleReading | null> {
	try {
		const answer = await fetch(asset(`examples/${name}.json`));
		return answer.ok ? readingIn(await answer.text()) : null;
	} catch {
		return null;
	}
}
