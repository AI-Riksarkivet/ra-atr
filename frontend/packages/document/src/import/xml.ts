/** An XML file as a tree: as much of XML as the files with a page's text have. */

export interface XmlNode {
	/** Without the prefix of its namespace. */
	name: string;
	attributes: Readonly<Record<string, string>>;
	children: XmlNode[];
	/** What is written in it, between its children. */
	text: string;
}

/** The name of an element at the beginning of its tag. */
const NAME = /^[^\s/!?]+/;
/** After the name: each attribute has a blank before it. */
const ATTRIBUTE = /\s([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** The end of a document type that has rules of its own, which stand in brackets. */
const AFTER_RULES = /\]\s*>/g;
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

/** Where the tag ends that begins there: with the first `>` that stands in no quotation marks; -1 where it does not. */
function endOfTag(source: string, from: number): number {
	for (let at = from; at < source.length; at++) {
		const sign = source[at]!;
		if (sign === '>') return at;
		if (sign !== '"' && sign !== "'") continue;
		at = source.indexOf(sign, at + 1);
		if (at < 0) break;
	}
	return -1;
}

/** The same for a document type. */
function endOfType(source: string, from: number): number {
	const end = source.indexOf('>', from);
	const rules = source.indexOf('[', from);
	if (rules < 0 || end < rules) return end;
	AFTER_RULES.lastIndex = rules;
	return AFTER_RULES.test(source) ? AFTER_RULES.lastIndex - 1 : -1;
}

/**
 * The file's outermost element. Throws where the file is no whole XML. It is read from its beginning to its end without
 * going back, so that a damaged file takes no longer than a whole one.
 */
export function readXml(source: string): XmlNode {
	const top: XmlNode = { name: '', attributes: {}, children: [], text: '' };
	const open = [top];
	let at = 0;
	const broken = (): Error =>
		new Error(`This is no whole XML: it breaks off at character ${at + 1}.`);
	/** Goes on behind the sign that is there, or has to be. */
	const goPast = (sign: string, there: number): void => {
		if (there < 0) throw broken();
		at = there + sign.length;
	};
	while (at < source.length) {
		const parent = open.at(-1)!;
		const from = at;
		const begins = (sign: string): boolean => source.startsWith(sign, from);
		if (!begins('<')) {
			const next = source.indexOf('<', from);
			at = next < 0 ? source.length : next;
			const text = source.slice(from, at);
			if (text.trim()) parent.text += plain(text);
		} else if (begins('<!--')) goPast('-->', source.indexOf('-->', from + 4));
		else if (begins('<?')) goPast('?>', source.indexOf('?>', from + 2));
		else if (begins('<!DOCTYPE')) goPast('>', endOfType(source, from));
		else if (begins('<![CDATA[')) {
			const end = source.indexOf(']]>', from + 9);
			goPast(']]>', end);
			parent.text += source.slice(from + 9, end);
		} else if (begins('</')) {
			const end = source.indexOf('>', from);
			const name = local(source.slice(from + 2, end).trimEnd());
			if (open.length === 1 || name !== parent.name) throw broken();
			goPast('>', end);
			open.pop();
		} else {
			const end = endOfTag(source, from);
			const tag = source.slice(from + 1, end);
			const name = NAME.exec(tag)?.[0];
			if (!name) throw broken();
			goPast('>', end);
			const attributes = attributesIn(tag.slice(name.length));
			const node: XmlNode = { name: local(name), attributes, children: [], text: '' };
			parent.children.push(node);
			if (!tag.endsWith('/')) open.push(node);
		}
	}
	const [root] = top.children;
	if (!root || open.length > 1) throw broken();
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
