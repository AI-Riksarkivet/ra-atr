import { beforeEach, describe, expect, it } from 'vitest';
import { blockName, kindName } from './block-names.ts';
import { setLocale } from './i18n.svelte.ts';

beforeEach(() => setLocale('en'));

describe('a kind of block', () => {
	it('is called by its word in the interface, else by the one that the model has for it', () => {
		expect(kindName('section-header')).toBe('Heading');
		expect(kindName('')).toBe('Region');
		expect(kindName('stamp-or-seal')).toBe('Stamp or seal');
		expect(kindName('constructor')).toBe('Constructor');
	});
});

describe('a block', () => {
	it('is called by its kind until a person names it', () => {
		const block = { id: 'group-7', name: 'Section-header 7', blockClass: 'Section-header' };
		expect(blockName(block)).toBe('Heading');
		expect(blockName({ ...block, name: 'The clerk’s note' })).toBe('The clerk’s note');
		expect(blockName({ id: 'group-1', name: 'text_region (93%)' })).toBe('Region');
		expect(blockName({ id: 'group-7', name: 'Region 7' })).toBe('Region');
		expect(blockName({ id: 'group-7', name: 'Region 2' })).toBe('Region 2');
	});
});
