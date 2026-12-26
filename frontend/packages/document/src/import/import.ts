/** Reads the files that hold the text of a page, whatever wrote them: ALTO, PAGE XML and plain text. */
import { readAlto } from './alto.ts';
import type { Transcription } from './blocks.ts';
import { readPageXml } from './page-xml.ts';
import { readText } from './text.ts';
import { readXml, type XmlNode } from './xml.ts';

/** By the file's outermost element. */
const READERS: Readonly<Record<string, (root: XmlNode) => Transcription[]>> = {
	alto: readAlto,
	PcGts: readPageXml,
};

/** The endings of the files that can hold one. */
export const TRANSCRIPTIONS = ['.xml', '.txt'] as const;

/**
 * The pages whose text a file holds. None for an XML file of another kind, as those that describe a whole volume. Throws
 * for one that is damaged.
 */
export function readTranscription(bytes: Uint8Array): Transcription[] {
	const text = textIn(bytes);
	if (!/^\s*<(?:\?xml|!--|[A-Za-z])/.test(text)) return readText(text);
	const root = readXml(text.trim());
	return READERS[root.name]?.(root) ?? [];
}

/** The letters of a file: in the encoding that it names itself, else in the one that fits. */
function textIn(bytes: Uint8Array): string {
	const [one, two] = bytes;
	const marked =
		one === 0xff && two === 0xfe ? 'utf-16le' : one === 0xfe && two === 0xff ? 'utf-16be' : null;
	const start = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
	const named = /^\s*<\?xml[^>]*?encoding\s*=\s*["']([\w.:-]+)/.exec(start)?.[1];
	for (const label of [marked, named, 'utf-8']) {
		try {
			if (label) return new TextDecoder(label, { fatal: true }).decode(bytes);
		} catch {
			// It is in another one, or this one has no such name.
		}
	}
	// What older programs in western Europe wrote, which has a letter for every byte.
	return new TextDecoder('windows-1252').decode(bytes);
}
