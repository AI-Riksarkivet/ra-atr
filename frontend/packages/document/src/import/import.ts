/** Reads the files that hold the text of a page, whatever wrote them: ALTO, PAGE XML and plain text. */
import { readAlto } from './alto.ts';
import type { Transcription } from './blocks.ts';
import { textIn } from './letters.ts';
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
