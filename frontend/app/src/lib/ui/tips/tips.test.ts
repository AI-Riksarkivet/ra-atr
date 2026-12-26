import { describe, expect, it } from 'vitest';
import { capsOf, tipOf } from './tips.ts';

const tip = (reading: Parameters<typeof tipOf>[0]) => tipOf(reading, false);

describe('what a tip says', () => {
	it('is the name of what shows no words', () => {
		expect(tip({ words: '', name: 'Zoom in' })).toEqual({ text: 'Zoom in', keys: [] });
	});

	it('is the name where less than that can be seen', () => {
		expect(tip({ words: ' 7 ', name: 'Page 7, read in part' })?.text).toBe('Page 7, read in part');
	});

	it('is nothing where the name can be read', () => {
		expect(tip({ words: '\n\tExport\n', name: 'export' })).toBeNull();
		expect(tip({ words: 'Export' })).toBeNull();
	});

	it('is what there is to say beyond the name', () => {
		const words = { words: 'Regions', name: 'Regions' };
		expect(tip({ ...words, about: 'Only the regions' })?.text).toBe('Only the regions');
	});

	it('repeats the words for a key, and where they are cut off', () => {
		expect(tip({ words: ' Gallery ', shortcuts: 'G' })).toEqual({ text: 'Gallery', keys: ['G'] });
		expect(tip({ words: 'A long name', cut: true })?.text).toBe('A long name');
	});

	it('gives way to the menu that is open there', () => {
		expect(tip({ words: '', name: 'Settings', open: true })).toBeNull();
	});
});

describe('the keys in a tip', () => {
	it('are called what is printed on them', () => {
		expect(capsOf('ArrowLeft PageUp', false)).toEqual(['←', 'PageUp']);
		expect(capsOf('Plus', false)).toEqual(['+']);
	});

	it('are those of this computer', () => {
		expect(capsOf('Control+Z Meta+Z', false)).toEqual(['Ctrl+Z']);
		expect(capsOf('Control+Z Meta+Z', true)).toEqual(['⌘+Z']);
		expect(capsOf('Control+Y', true)).toEqual(['Ctrl+Y']);
	});
});
