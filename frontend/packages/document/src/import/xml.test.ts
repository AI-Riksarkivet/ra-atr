/** XML as a tree, also where it is written in a way that no program chooses. */
import { describe, expect, it } from 'vitest';
import { readXml, type XmlNode } from './xml.ts';

/** The tree in short: `a(b c)[text]`. */
const short = ({ name, children, text }: XmlNode): string =>
	name +
	(children.length > 0 ? `(${children.map(short).join(' ')})` : '') +
	(text ? `[${text}]` : '');
const tree = (source: string): string => short(readXml(source));

describe('an XML file', () => {
	it.each([
		['elements in each other', '<a><b><c/></b><b></b></a>', 'a(b(c) b)'],
		['the names without the prefixes', '<x:a xmlns:x="y"><z:b/></x:a>', 'a(b)'],
		['blanks where they may be', '<a ><b\n\t/ ></b ></a \n>', 'a(b)'],
		[
			'what is written between them, but no blanks alone',
			'<a> one <b/> \n <b/>two</a>',
			'a(b b)[ one two]',
		],
		['something behind it', '<a/>\n<!-- end -->\n', 'a'],
	])('has %s', (_, source, expected) => {
		expect(tree(source)).toBe(expected);
	});

	it('has attributes in quotation marks of both kinds, with whatever stands in them', () => {
		const { attributes, children } = readXml(
			`<a b="1 > 0" c='"' d = "it's"\n e='/' f="&lt;&#229;&#xE5;"/>`,
		);
		expect(attributes).toEqual({ b: '1 > 0', c: '"', d: "it's", e: '/', f: '<åå' });
		expect(children).toEqual([]);
		expect(tree(`<a b='>' c=">"><d e="/"></d></a>`)).toBe('a(d)');
	});

	it.each([
		['a comment', '<!-- <x> --><a/>', 'a'],
		['one that begins like its end', '<!--><x/>--><a/>', 'a'],
		['an instruction', '<?xml version="1.0"?><a/>', 'a'],
		['one that begins like its end, too', '<?><x/>?><a/>', 'a'],
		['a document type', '<!DOCTYPE a><a/>', 'a'],
		['one before text in brackets', '<!DOCTYPE a><a>[b]</a>', 'a[[b]]'],
		['one with rules', '<!DOCTYPE a [<!ENTITY b "]"><!ENTITY c "">] ><a>[d]></a>', 'a[[d]>]'],
		['one with rules after a comment', '<!-- [ ]> --><!DOCTYPE a [<!ENTITY b "">]><a/>', 'a'],
	])('has %s, which is passed over', (_, source, expected) => {
		expect(tree(source)).toBe(expected);
	});

	it('has text that is taken as it is', () => {
		expect(tree('<a>1<![CDATA[ <b> &amp; ]] ]]>2<![CDATA[]]></a>')).toBe('a[1 <b> &amp; ]] 2]');
	});
});

describe('a file that is no whole XML', () => {
	it.each([
		['nothing in it', '', 1],
		['no element', '<!-- a -->', 11],
		['an element that is not closed', '<a><b></b>', 11],
		['one that is closed before another in it', '<a><b></a></b>', 7],
		['one that is closed twice', '<a></a></a>', 8],
		['an end of nothing', '<a/></>', 5],
		['an element without a name', '<a>< b/></a>', 4],
		['a name that breaks off', '<a><bcd', 4],
		['an attribute that breaks off', '<a b="1><c/></a>', 1],
		['an end that breaks off', '<a></a', 4],
		['a comment that breaks off', '<a/><!-- b --', 5],
		['an instruction that breaks off', '<?xml', 1],
		['a document type that breaks off', '<!DOCTYPE a', 1],
		['one whose rules break off', '<!DOCTYPE a [<b>', 1],
		['text that breaks off', '<a><![CDATA[b]]', 4],
	])('has %s, and says where', (_, source, at) => {
		expect(() => readXml(source)).toThrow(`breaks off at character ${at}.`);
	});

	it('is known as such soon, however long it is', () => {
		const long = 2_000_000;
		for (const source of [`<${'a'.repeat(long)}`, `<a${'"'.repeat(long + 1)}`])
			expect(() => readXml(source)).toThrow('breaks off');
		expect(readXml(`<a ${'!'.repeat(long)}/>`).attributes).toEqual({});
	});
});
