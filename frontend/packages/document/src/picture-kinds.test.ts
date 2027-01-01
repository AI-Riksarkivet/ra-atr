import { strFromU8, strToU8 } from 'fflate';
import { expect, it } from 'vitest';
import { classKey, isPictureKind } from './blocks.ts';
import { exportPages } from './export.ts';
import { readerPage } from './fixtures.ts';
import { readTranscription } from './import/import.ts';
import { KINDS } from './kinds.ts';
import type { Page } from './page.ts';

const PICTURES = KINDS.filter((kind) => isPictureKind(classKey(kind)));

/** A page with a picture of each kind on it, and nothing else. */
function pictured(): Page {
	const page = readerPage();
	const groups = PICTURES.map((blockClass, i) => ({
		...page.groups[0]!,
		id: `group-${i}`,
		blockClass,
		lineIds: [],
		rect: { x: 100, y: 100 + 120 * i, w: 300, h: 100 },
	}));
	return { ...page, lines: [], groups };
}

it('knows a seal, a stamp, a photograph, a map and a drawing for pictures', () => {
	expect(PICTURES).toEqual(['Picture', 'Photograph', 'Drawing', 'Map', 'Seal', 'Stamp']);
	expect(isPictureKind('chart')).toBe(false);
});

it.each(['page', 'alto'] as const)(
	'has what a picture is in %s, and reads it again',
	async (format) => {
		const { bytes } = await exportPages([pictured()], { format, name: 'Brev', now: new Date(0) });
		const [read] = readTranscription(bytes);
		expect(read!.groups.map(({ blockClass }) => blockClass)).toEqual(PICTURES);
	},
);

it('has them all in hOCR', async () => {
	const { bytes } = await exportPages([pictured()], {
		format: 'hocr',
		name: 'Brev',
		now: new Date(0),
	});
	expect(strFromU8(bytes).match(/class="ocr_photo"/g)).toHaveLength(PICTURES.length);
});

it('takes the word of another program for what a picture is', () => {
	const region = (name: string, about = '') =>
		`<${name} id="r${about.length}${name}"${about}><Coords points="5,5 25,5 25,45"/></${name}>`;
	const regions = [
		region('GraphicRegion', ' type="stamp"'),
		region('GraphicRegion', ' type="decoration"'),
		region('MapRegion'),
		region('ImageRegion'),
	];
	const [read] = readTranscription(
		strToU8(
			`<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="a.jpg" imageWidth="100" imageHeight="100">${regions.join('')}</Page></PcGts>`,
		),
	);
	const kinds = read!.groups.map(({ blockClass }) => classKey(blockClass));
	expect(kinds).toEqual(['stamp', 'picture', 'map', 'picture']);
});
