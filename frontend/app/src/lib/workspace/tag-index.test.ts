// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Tag } from '@ra-atr/document';
import type { ImageDocument } from '#lib/types.ts';
import { tagIndex } from './tag-index.ts';

type Said = readonly [text: string, ...tags: Tag[]];

/** A page with a block for each list of lines. */
function page(id: string, ...blocks: Said[][]): ImageDocument {
	let next = 0;
	const lines: unknown[] = [];
	const groups = blocks.map((block, i) => ({
		id: `b${i}`,
		lineIds: block.map(([text, ...tags]) => {
			lines.push({ id: next, text, ...(tags.length > 0 && { tags }) });
			return next++;
		}),
	}));
	return { id, lines, groups } as unknown as ImageDocument;
}
const person = (from: number, to: number): Tag => ({ kind: 'person', from, to });
const place = (from: number, to: number): Tag => ({ kind: 'place', from, to });

describe('tagIndex', () => {
	it('has each name once, with every place that it stands in', () => {
		const pages = [
			page('p1', [['Anna Berg i Umeå', person(0, 2), place(3, 4)]], [['ANNA BERG', person(0, 2)]]),
			page('p2', [['ingen'], ['för Anna Berg', person(1, 3)]]),
		];
		const index = tagIndex(pages, 'sv');
		expect(index.map(({ kind, name }) => [kind, name])).toEqual([
			['person', 'Anna Berg'],
			['place', 'Umeå'],
		]);
		expect(
			index[0]!.mentions.map(({ page, group, line, words, number }) => [
				page.id,
				group,
				line,
				words,
				number,
			]),
		).toEqual([
			['p1', 'b0', 0, [0, 2], 1],
			['p1', 'b1', 1, [0, 2], 2],
			['p2', 'b0', 1, [1, 3], 2],
		]);
	});

	it('keeps a person and a place of the same name apart', () => {
		const index = tagIndex([page('p', [['Berg i Berg', person(0, 1), place(2, 3)]])], 'sv');
		expect(index.map(({ kind }) => kind).sort()).toEqual(['person', 'place']);
	});

	it('goes by the alphabet of the language', () => {
		const said: Said = ['Ödla Zorn Åberg', person(0, 1), person(1, 2), person(2, 3)];
		const names = (locale: string) => tagIndex([page('p', [said])], locale).map(({ name }) => name);
		expect(names('sv')).toEqual(['Zorn', 'Åberg', 'Ödla']);
		expect(names('en')).toEqual(['Åberg', 'Ödla', 'Zorn']);
	});

	it('is empty where nothing is tagged', () => {
		expect(tagIndex([page('p', [['Anna']])], 'en')).toEqual([]);
	});
});
