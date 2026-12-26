/** What was read as data: JSON with everything that is known, CSV with a row for every line. */
import { onScan } from '../blocks.ts';
import type { Page } from '../page.ts';

function record(page: Page) {
	const { part } = page;
	return {
		name: page.name,
		page: page.pageNumber,
		side: part?.side,
		source: page.source,
		image: part?.scan ?? page.imageSize ?? null,
		// The page on the scan: how far it has to be turned clockwise, once it is cut out.
		part: part && { ...part.rect, turn: part.turn },
		groups: onScan(page).blocks.map((block) => ({
			name: block.name,
			class: block.cls,
			model: block.model ?? undefined,
			rect: block.rect,
			lines: block.lines.map(({ text, place, confidence }) => ({
				text,
				...(text.includes('\t') ? { cells: text.split('\t') } : {}),
				...(confidence === null ? {} : { confidence }),
				...(place ? { bbox: place.rect } : {}),
				...(place?.polygon ? { polygon: place.polygon } : {}),
			})),
		})),
	};
}

export const writeJson = (page: Page): string => JSON.stringify(record(page), null, 2);

export const joinJson = (pages: readonly Page[]): string =>
	JSON.stringify({ pages: pages.map(record) }, null, 2);

const COLUMNS = [
	'page',
	'side',
	'name',
	'block',
	'class',
	'line',
	'text',
	'confidence',
	'x',
	'y',
	'width',
	'height',
];

/** A value in a row. One that a spreadsheet would run as a formula is kept as text by the apostrophe before it. */
function cell(value: string | number | null | undefined): string {
	if (typeof value !== 'string') return value === null || value === undefined ? '' : String(value);
	const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return /[",\n\r\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function joinCsv(pages: readonly Page[]): string {
	const rows = pages.flatMap((page) =>
		onScan(page).blocks.flatMap((block, b) =>
			block.lines.map(({ text, place, confidence }, l) => [
				page.pageNumber,
				page.part?.side,
				page.name,
				b + 1,
				block.cls ?? block.name,
				l + 1,
				text,
				confidence === null ? null : Number(confidence.toFixed(3)),
				place?.rect.x,
				place?.rect.y,
				place?.rect.w,
				place?.rect.h,
			]),
		),
	);
	// The mark at the start tells a spreadsheet that the file is UTF-8.
	return `\ufeff${[COLUMNS, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const writeCsv = (page: Page): string => joinCsv([page]);
