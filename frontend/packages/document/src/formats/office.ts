/** What a file of Word's and one of Excel's have in common: a ZIP with parts in XML, and lists of what these are. */
import { strToU8, type Zippable } from 'fflate';
import { attributes, escapeXml } from '../xml.ts';
import { zipped } from './zip.ts';

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export interface OfficePart {
	/** Where it lies beside the main part, `worksheets/sheet1.xml`. */
	path: string;
	/** What it is to the main part. */
	is: 'styles' | 'settings' | 'worksheet' | 'sharedStrings';
	xml: string;
}

export interface OfficeFile {
	/** The folder of all parts, the name of the main one, and what both formats call their own parts. */
	program: { folder: 'word' | 'xl'; main: string; family: string; mainIs: string };
	/** The main part. It names the others by `rId1`, `rId2` and so on, in their order. */
	main: string;
	others: readonly OfficePart[];
	/** Pictures, by their paths beside the main part. They are numbered on from the others. */
	pictures?: readonly { path: string; jpeg: Uint8Array }[];
	title: string;
	/** What stands in the file's properties about where it comes from. */
	about: string;
	now: Date;
}

export const WORD: OfficeFile['program'] = {
	folder: 'word',
	main: 'document.xml',
	family: 'wordprocessingml',
	mainIs: 'document.main',
};
export const EXCEL: OfficeFile['program'] = {
	folder: 'xl',
	main: 'workbook.xml',
	family: 'spreadsheetml',
	mainIs: 'sheet.main',
};

/** How one part leads to others. */
const relationships = (to: readonly { type: string; target: string }[]): string =>
	`${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${to
		.map(
			({ type, target }, i) =>
				`<Relationship${attributes({ Id: `rId${i + 1}`, Type: type, Target: target })}/>`,
		)
		.join('')}</Relationships>`;

const properties = ({ title, about, now }: OfficeFile): string =>
	`${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:description>${escapeXml(about)}</dc:description><dcterms:created xsi:type="dcterms:W3CDTF">${now.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`;

/** The file's bytes. */
export function officeFile(file: OfficeFile): Uint8Array<ArrayBuffer> {
	const { program, main, others, pictures = [], now } = file;
	const { folder, family } = program;
	const own = (kind: string) =>
		`application/vnd.openxmlformats-officedocument.${family}.${kind}+xml`;
	const typed = [
		{ path: `${folder}/${program.main}`, type: own(program.mainIs) },
		...others.map(({ path, is }) => ({ path: `${folder}/${path}`, type: own(is) })),
		{
			path: 'docProps/core.xml',
			type: 'application/vnd.openxmlformats-package.core-properties+xml',
		},
	];
	const types = `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${pictures.length > 0 ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}${typed
		.map(({ path, type }) => `<Override PartName="/${path}" ContentType="${type}"/>`)
		.join('')}</Types>`;

	const parts: Record<string, string> = {
		'[Content_Types].xml': types,
		'_rels/.rels': relationships([
			{ type: `${RELATIONSHIPS}/officeDocument`, target: `${folder}/${program.main}` },
			{ type: `${PACKAGE}/relationships/metadata/core-properties`, target: 'docProps/core.xml' },
		]),
		'docProps/core.xml': properties(file),
		[`${folder}/${program.main}`]: HEAD + main,
		[`${folder}/_rels/${program.main}.rels`]: relationships(
			[...others, ...pictures.map(({ path }) => ({ path, is: 'image' }))].map(({ path, is }) => ({
				type: `${RELATIONSHIPS}/${is}`,
				target: path,
			})),
		),
	};
	for (const { path, xml } of others) parts[`${folder}/${path}`] = HEAD + xml;

	const files: Zippable = {};
	for (const [path, xml] of Object.entries(parts)) files[path] = strToU8(xml);
	// A JPEG gets no smaller.
	for (const { path, jpeg } of pictures) files[`${folder}/${path}`] = [jpeg, { level: 0 }];
	return zipped(files, now);
}
