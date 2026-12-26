/** For tests: a reading with everything in it that one can have. */
import type { Reading } from './wire.ts';

export const scan = { width: 600, height: 400 };

/** Words that the server says no more of than how sure the model was. */
const sure = (...certainties: number[]) => certainties.map((certainty) => ({ certainty }));

/** An opening of the archive's: text on the left page, a table and a picture on the right one, which broke off. */
export const opening: Reading = {
	scan: {
		name: 'A0065848_00010',
		...scan,
		volume: {
			id: 'A0065848',
			title: 'Domböcker',
			reference: 'SE/KrA/0082/I/1',
			date: '1688-1693',
			scan: 10,
		},
		picture: 'https://archive.example/10.jpg',
	},
	model: 'Swemotron-HTR',
	pages: [
		{
			side: 'left',
			part: { rect: { x: 0, y: 0, w: 300, h: 400 }, turn: 0 },
			width: 300,
			height: 400,
			picture: 'https://archive.example/10-left.jpg',
			spot: [16, 8],
			isComplete: true,
			blocks: [
				{
					kind: 'Title',
					box: { x: 20, y: 10, w: 200, h: 30 },
					lines: [
						{
							text: 'Anno 1688',
							certainty: 0.95,
							words: [
								{ certainty: 0.9, near: [22, 12, 80, 20], looked: [30, 20, 0.75, 60, 20, 0.25] },
								{ certainty: 1, near: [120, 12, 70, 20], looked: [130, 20, 1] },
							],
						},
					],
				},
				{
					kind: 'Text',
					box: { x: 20, y: 50, w: 250, h: 300 },
					lines: [
						{ text: 'Commendera, swarade han', certainty: 0.8, words: sure(0.5, 0.9, 1) },
						{ text: 'ney', certainty: 0.7, words: sure(0.7) },
					],
				},
			],
		},
		{
			side: 'right',
			part: { rect: { x: 300, y: 0, w: 300, h: 400 }, turn: 180 },
			width: 300,
			height: 400,
			isComplete: false,
			blocks: [
				{ kind: 'Picture', box: { x: 5, y: 5, w: 50, h: 50 }, lines: [] },
				{
					kind: 'Table',
					box: { x: 10, y: 100, w: 280, h: 100 },
					lines: [
						{ text: 'Rogh\t12 t:r', certainty: 0.6, words: sure(0.4, 0.8, 0.6) },
						{ text: 'Korn\t', certainty: 1, words: sure(1) },
					],
				},
				{ kind: 'Text', box: null, lines: [{ text: 'och sedan' }] },
			],
		},
	],
	notes: [],
};

/** A picture of a folder, read by a model that says where its lines are. */
export const byLines: Reading = {
	scan: { name: 'letter.jpg', ...scan },
	model: 'Lines 2',
	pages: [
		{
			...scan,
			isComplete: true,
			blocks: [
				{
					name: 'paragraph (90%)',
					box: { x: 10, y: 20, w: 300, h: 80 },
					lines: [
						{
							text: 'Kära syster',
							certainty: 0.91,
							box: { x: 12, y: 22, w: 200, h: 30 },
							polygon: [12, 22, 212, 24, 210, 52],
						},
					],
				},
				{ box: { x: 10, y: 120, w: 90, h: 20 }, lines: [{ text: 'Din broder', certainty: 0.8 }] },
			],
		},
	],
	notes: [],
};
