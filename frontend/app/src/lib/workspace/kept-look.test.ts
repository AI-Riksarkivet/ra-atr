// @vitest-environment node
import { AS_DESIGNED, type MarkLook } from '@ra-atr/page-viewer';
import { HUES } from '@ra-atr/page-viewer/light';
import { describe, expect, it } from 'vitest';
import { readLook } from './kept-look.ts';

describe('readLook', () => {
	const first = {
		marks: ['regions', 'lines'],
		look: AS_DESIGNED,
		own: [],
		filter: false,
		tags: false,
		columns: null,
		pictureColumns: null,
		galleryFilter: false,
		sketch: true,
	};

	it('starts with the regions and their lines, as they were designed', () => {
		expect(readLook(null)).toEqual(first);
	});

	it('gives back what was kept, colours of the person’s own among it', () => {
		const look: MarkLook = {
			areas: {
				colour: '#12ab9F',
				kinds: { table: '#445566' },
				hidden: ['picture', ''],
				outline: 0,
				fill: 1,
			},
			words: { colour: HUES.magenta, outline: 0.25, fill: 0 },
			attention: { colour: '#123456', glow: 0.5 },
			found: { colour: '#654321', outline: 0.5, fill: 0.1 },
		};
		const kept = {
			marks: ['regions', 'attention'],
			own: ['#12ab9f'],
			filter: true,
			tags: true,
			columns: 3,
			pictureColumns: 2,
			galleryFilter: true,
			sketch: false,
		};
		expect(readLook({ ...kept, ...look })).toEqual({ ...kept, look });
	});

	it('keeps what is right beside what is not', () => {
		const kept = {
			areas: {
				colour: null,
				kinds: { table: 'red', text: '#00ff00' },
				hidden: ['picture', 3],
				outline: 2,
				fill: 0.5,
				more: 1,
			},
			words: { fill: '1' },
			attention: { glow: '1' },
			own: ['red', '#00ff00', 7],
		};
		expect(readLook(kept)).toEqual({
			...first,
			look: {
				areas: {
					...AS_DESIGNED.areas,
					kinds: { text: '#00ff00' },
					hidden: ['picture'],
					fill: 0.5,
				},
				words: AS_DESIGNED.words,
				attention: AS_DESIGNED.attention,
				found: AS_DESIGNED.found,
			},
			own: ['#00ff00'],
		});
	});

	it.each([
		'no object',
		7,
		[],
		{ marks: 7, areas: 'red', words: 7, own: '#00ff00' },
		{ areas: { kinds: '#00ff00', hidden: 'table' } },
		{ columns: 0 },
		{ columns: 2.5, sketch: null },
		{ columns: '3' },
	])('takes nothing from %j', (kept) => {
		expect(readLook(kept)).toEqual(first);
	});
});
