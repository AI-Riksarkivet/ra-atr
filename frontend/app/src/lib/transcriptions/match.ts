/**
 * Which scan the text in a file is of. A file has the name of its picture, whatever wrote it: `0012.xml` is of
 * `0012.jpg`. Where it is called something else, the picture that it names itself is looked for.
 */
import { plainName, type Transcription } from '@ra-atr/document';

/** The text of a page as a file has it. */
export interface FoundText extends Transcription {
	/** The file's name. */
	file: string;
	/** The folder that the file lies in; '' where that is not known. */
	folder: string;
	/** Riksarkivet had it. */
	inArchive?: true;
}

/** A scan that a text may be of. */
export interface ScanFile {
	/** The name of its picture. */
	name: string;
	/** The folder that the picture lay in when it was opened, where that is known. */
	folder?: string;
}

type Side = 'left' | 'right';

/** A text that is of the whole scan, or of one of the two pages on it. */
export interface ScanText extends FoundText {
	side?: Side;
}

/** What there is for a scan. */
export interface Match<Scan> {
	scan: Scan;
	/** Its texts, each of them whole or in its two halves. */
	texts: ScanText[][];
}

/** From the one that says the most of a page to the one that says the least. */
const FORMATS = ['page', 'alto', 'txt'] as const satisfies Transcription['format'][];

/** What a file is called, whatever wrote it and in whatever way: without its ending, where that is a picture's. */
export const keyOf = (name: string): string => plainName(name).normalize('NFC').toLowerCase();

/** `0012.alto.xml` and `0012.jpg.xml` are both of `0012.jpg`. */
const fileKey = (name: string): string =>
	keyOf(name.replace(/\.(?:xml|txt)$/i, '').replace(/\.(?:alto|page)$/i, ''));

/** Some programs write the whole path of the picture. */
const pictureKey = (picture: string | null): string[] =>
	picture ? [keyOf(picture.replace(/^.*[\\/]/, ''))] : [];

/** What the scan that a text is of may be called, the likeliest first. */
function keysOf({ format, file, picture, number }: FoundText): string[] {
	if (number === null) return [fileKey(file), ...pictureKey(picture)];
	// It is one of several in the file: plain text names each one's picture, the others count them.
	return format === 'txt'
		? pictureKey(picture)
		: [...pictureKey(picture), fileKey(file)].map((key) => `${key}#${number}`);
}

/** The pages of `brev.pdf` are called `brev-01.jpg`, `brev-02.jpg` and so on. */
function scanKeys({ name }: ScanFile): string[] {
	const key = keyOf(name);
	const [, of, number] = /^(.+)[-_]0*(\d+)$/.exec(key) ?? [];
	return of ? [key, `${of}#${number}`] : [key];
}

/** The folder that a file lies in. */
export const folderOf = (path = ''): string => path.replace(/[\\/]?[^\\/]*$/, '');

const partsOf = (folder: string): string[] => folder.split(/[\\/]/).filter(Boolean);

/** How many folders two files have in common, from the outermost on. */
export function inCommon(one: string, other: string): number {
	const [a, b] = [partsOf(one), partsOf(other)];
	const at = a.findIndex((name, i) => name !== b[i]);
	return at < 0 ? a.length : at;
}

/**
 * The scans that there is a text for, and the texts that are of none of them. Of the formats that a scan has files in,
 * the one that says the most is taken: a program may write the same text in all of them.
 */
export function matchTexts<Scan extends ScanFile>(
	texts: readonly FoundText[],
	scans: readonly Scan[],
): { matches: Match<Scan>[]; others: FoundText[] } {
	const named = new Map<string, Scan[]>();
	for (const scan of scans)
		for (const key of scanKeys(scan)) named.set(key, [...(named.get(key) ?? []), scan]);
	const found = new Map<Scan, ScanText[]>();

	/** The scan of that name. Of several the one that lies nearest, and of those as near the first that has no such text yet. */
	const nearest = (key: string, { folder, format }: FoundText, side?: Side): Scan | undefined => {
		const own = named.get(key) ?? [];
		const near = own.map((scan) => inCommon(scan.folder ?? '', folder));
		const nearestOf = own.filter((_, i) => near[i] === Math.max(...near));
		const has = (scan: Scan) =>
			found.get(scan)?.some((text) => text.format === format && text.side === side);
		return nearestOf.find((scan) => !has(scan)) ?? nearestOf[0];
	};
	const placeOf = (text: FoundText): { scan: Scan; side?: Side } | undefined => {
		for (const key of keysOf(text)) {
			const whole = nearest(key, text);
			if (whole) return { scan: whole };
			// This app names the text of one page of an opening so.
			const [, of, side] = /^(.+)_(left|right)$/.exec(key) ?? [];
			const half = of && nearest(of, text, side as Side);
			if (half) return { scan: half, side: side as Side };
		}
	};

	const others: FoundText[] = [];
	for (const text of texts) {
		const place = placeOf(text);
		if (!place) others.push(text);
		else {
			const { scan, side } = place;
			found.set(scan, [...(found.get(scan) ?? []), { ...text, ...(side && { side }) }]);
		}
	}
	const matches = [...found].map(([scan, all]) => {
		const best = FORMATS.find((format) => all.some((text) => text.format === format));
		return { scan, texts: together(all.filter(({ format }) => format === best)) };
	});
	return { matches, others };
}

/** The two halves of a scan that lie in the same folder are one text of it. */
function together(texts: readonly ScanText[]): ScanText[][] {
	const all: ScanText[][] = [];
	for (const text of texts) {
		const beside = all.find(
			([first]) =>
				first.side && text.side && first.side !== text.side && first.folder === text.folder,
		);
		if (beside?.length === 1) beside.push(text);
		else all.push([text]);
	}
	return all.map((its) => its.toSorted((a, b) => (a.side ?? '').localeCompare(b.side ?? '')));
}
