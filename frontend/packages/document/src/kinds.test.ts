import { expect, it } from 'vitest';
import { byKind, kindName, kindsOn } from './kinds.ts';

it('calls a kind of block by a word of the language, else by the one that the model has for it', () => {
	expect(kindName('section-header', 'en')).toBe('Heading');
	expect(kindName('section-header', 'sv')).toBe('Rubrik');
	expect(kindName('stamp-or-seal', 'sv')).toBe('Stamp or seal');
	expect(kindName('', 'sv')).toBe('Region');
	expect(kindName('constructor', 'en')).toBe('Constructor');
});

it('lists the kinds in one order, whatever is on the page, and last those that only the model has a word for', () => {
	const kinds = ['stamp', 'page-footer', '', 'text', 'seal', 'title', 'table'];
	expect(kinds.toSorted(byKind)).toEqual([
		'title',
		'text',
		'table',
		'page-footer',
		'',
		'seal',
		'stamp',
	]);
});

it('counts the kinds of block on a page, but for one that is still being written', () => {
	const block = (blockClass?: string, reader = true) => {
		return { id: 'b', name: 'b', lineIds: [], collapsed: false, reader, blockClass };
	};
	const groups = [block('Text'), block('Section_header'), block('Text'), block()];
	expect([...kindsOn({ groups })]).toEqual([
		['text', 2],
		['section-header', 1],
	]);
	expect([...kindsOn({ groups: [block(undefined, false)] })]).toEqual([['', 1]]);
});
