/** An XML file as a tree: as much of XML as the files with a page's text have. */

export interface XmlNode {
	/** Without the prefix of its namespace. */
	name: string;
	attributes: Readonly<Record<string, string>>;
	children: XmlNode[];
	/** What is written in it, between its children. */
	text: string;
}

/** In its order: what is passed over, text as it is, the end of an element, the beginning of one, and text. */
const TOKEN =
	/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\]\s*)?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"'/]|"[^"]*"|'[^']*'|\/(?!>))*)(\/?)>|([^<]+)/gy;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const REFERENCE = /&(?:#x([\da-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi;
const NAMED: Readonly<Record<string, string>> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
};

const plain = (text: string): string =>
	text
		.replace(/\r\n?/g, '\n')
		.replace(REFERENCE, (whole, hex: string, decimal: string, name: string) => {
			if (name) return NAMED[name.toLowerCase()] ?? whole;
			const code = hex ? parseInt(hex, 16) : Number(decimal);
			return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
		});

const local = (name: string): string => name.slice(name.indexOf(':') + 1);

function attributesIn(text: string): Record<string, string> {
	const found: Record<string, string> = {};
	for (const [, name, quoted, single] of text.matchAll(ATTRIBUTE))
		found[name!] = plain(quoted ?? single ?? '');
	return found;
}

/** The file's outermost element. Throws where the file is no whole XML. */
export function readXml(source: string): XmlNode {
	const top: XmlNode = { name: '', attributes: {}, children: [], text: '' };
	const open = [top];
	let end = 0;
	for (const [token, data, closed, name, attributes, isEmpty, text] of source.matchAll(TOKEN)) {
		const parent = open.at(-1)!;
		if (name) {
			const node = {
				name: local(name),
				attributes: attributesIn(attributes!),
				children: [],
				text: '',
			};
			parent.children.push(node);
			if (!isEmpty) open.push(node);
		} else if (closed) {
			if (open.length === 1 || local(closed) !== parent.name) break;
			open.pop();
		} else if (data ?? text?.trim()) parent.text += data ?? plain(text!);
		end += token.length;
	}
	const [root] = top.children;
	if (!root || open.length > 1 || end < source.length)
		throw new Error(`This is no whole XML: it breaks off at character ${end + 1}.`);
	return root;
}

/** The children of this name. */
export const all = (node: XmlNode | undefined, name: string): XmlNode[] =>
	node?.children.filter((child) => child.name === name) ?? [];

/** The first child of the first of these names, and so on, as far down as names are given. */
export const first = (node: XmlNode | undefined, ...names: string[]): XmlNode | undefined =>
	names.reduce<XmlNode | undefined>(
		(from, name) => from?.children.find((child) => child.name === name),
		node,
	);

/** An attribute that is a number; undefined where it is not there, or is none. */
export function numberIn(node: XmlNode | undefined, name: string): number | undefined {
	const value = node?.attributes[name]?.trim();
	return value && Number.isFinite(Number(value)) ? Number(value) : undefined;
}
