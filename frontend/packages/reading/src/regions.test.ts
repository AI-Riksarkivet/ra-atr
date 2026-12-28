import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { classOf } from './classes.ts';
import { AS_REGIONS, SCHEMA } from './regions.ts';

const fits = new Ajv2020().compile(SCHEMA);
const [box, text] = [[100, 200, 900, 400], { kind: 'Text', lines: ['En rad', 'och en till'] }];

describe('the form of an answer by regions', () => {
	it('holds a page with a text, a table and a picture', () => {
		const regions = [
			{ ...text, box },
			{
				kind: 'Table',
				box,
				rows: [
					['År', 'Summa'],
					['1734', ''],
				],
			},
			{ kind: 'Picture', box, lines: [] },
		];
		expect(fits({ regions })).toBe(true);
		expect(fits({ regions: [] })).toBe(true);
	});

	it.each([
		['a region without a place', [text]],
		['a place with three numbers', [{ ...text, box: [1, 2, 3] }]],
		['a place in more than thousandths', [{ ...text, box: [0, 0, 1200, 40] }]],
		['a table by its lines', [{ ...text, kind: 'Table', box }]],
		['a text by its rows', [{ kind: 'Text', box, rows: [['a']] }]],
		['a kind that nobody knows', [{ ...text, kind: 'Stamp', box }]],
		['anything besides', [{ ...text, box, language: 'sv' }]],
	])('does not hold %s', (_, regions) => {
		expect(fits({ regions })).toBe(false);
	});

	it('has the kinds that the app has, and the words name each of them', () => {
		const kinds = SCHEMA.properties.regions.items.anyOf.flatMap(
			({ properties }) => properties.kind.enum as string[],
		);
		expect(kinds.filter((kind) => classOf(kind) !== kind)).toEqual([]);
		const named = /"kind": one of (.*)/.exec(AS_REGIONS)![1]!.split(', ');
		expect(named.toSorted()).toEqual(kinds.toSorted());
	});

	it('is shown in the guide as it is asked for', () => {
		const guide = readFileSync('../../../docs/getting-started/other-models.md', 'utf8');
		const unindented = guide.replace(/^ {4}/gm, '');
		expect(unindented).toContain(AS_REGIONS);
		const shown = [...unindented.matchAll(/^```\s*json[^\n]*\n([\s\S]*?)\n```/gm)].map(
			([, json]) => JSON.parse(json!) as unknown,
		);
		expect(shown).toContainEqual(SCHEMA);
		// And an answer that has this form.
		expect(shown.some((one) => fits(one))).toBe(true);
	});
});
