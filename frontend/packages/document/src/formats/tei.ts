/** TEI P5 (https://tei-c.org/), for editions: the text, and beside it where on which image every part stands. */
import { blockRect, blockRows, classKey, modelsOf, onScan, type WrittenLine } from '../blocks.ts';
import type { About, Page, Rect } from '../page.ts';
import { cutTags, taggedIn, type Tag } from '../tags.ts';
import { cutLinesOf, withoutMark } from '../whole-words.ts';
import { attributes, escapeXml } from '../xml.ts';

const NAMES: Readonly<Record<string, string>> = {
	person: 'persName',
	place: 'placeName',
	date: 'date',
};

/** An attribute that names a kind has no space in it. */
const asType = (kind: string): string => kind.trim().replaceAll(/\s+/g, '_');

/** The words of a line, those that a person has tagged in the element for it: `rs` for a kind of their own. */
function tagged(text: string, tags: readonly Tag[] | undefined): string {
	let at = 0;
	const parts = taggedIn({ text, tags }).map(({ kind, text: words, range: [from, to] }) => {
		const before = escapeXml(text.slice(at, from));
		at = to;
		const name = Object.hasOwn(NAMES, kind) ? NAMES[kind] : null;
		const type = attributes({ type: name ? null : asType(kind) });
		return `${before}<${name ?? 'rs'}${type}>${escapeXml(words)}</${name ?? 'rs'}>`;
	});
	return parts.join('') + escapeXml(text.slice(at));
}

/** The same of a table's row, cell by cell. */
function taggedCells({ text, tags }: WrittenLine, columns: number): string[] {
	let at = 0;
	const cells = text.split('\t').map((cell) => {
		const from = at;
		at += cell.match(/\S+/g)?.length ?? 0;
		return tagged(cell, cutTags(tags, [from, at]));
	});
	return [...cells, ...Array<string>(columns - cells.length).fill('')];
}

const numberOf = ({ pageNumber, part }: Page): string | undefined =>
	pageNumber === undefined ? undefined : [pageNumber, part?.side].filter(Boolean).join(' ');

const zone = (rect: Rect) =>
	attributes({ ulx: rect.x, uly: rect.y, lrx: rect.x + rect.w, lry: rect.y + rect.h });

/** What a list says that the picture is. */
function described({ title, date, reference }: About = {}): string {
	const parts = [
		title && `<title>${escapeXml(title)}</title>`,
		date && `<date>${escapeXml(date)}</date>`,
		reference && `<idno>${escapeXml(reference)}</idno>`,
	].filter(Boolean);
	return parts.length > 0 ? `\n      <desc>${parts.join(' ')}</desc>` : '';
}

interface Element {
	name: string;
	type?: string | null;
	place?: string;
}

/** TEI's own elements for the kinds of region that it has one for; `fw` is what a page has beside its text. */
const ELEMENTS: ReadonlyMap<string, Element> = new Map([
	['', { name: 'p', type: null }],
	['text', { name: 'p', type: null }],
	['title', { name: 'head' }],
	['section-header', { name: 'head' }],
	['marginalia', { name: 'note', place: 'margin' }],
	['footnote', { name: 'note', place: 'bottom' }],
	['page-header', { name: 'fw', type: 'header', place: 'top' }],
	['page-footer', { name: 'fw', type: 'footer', place: 'bottom' }],
	['page-number', { name: 'fw', type: 'pageNum' }],
]);

/** A region as TEI has it. */
interface Part {
	isHead: boolean;
	xml: string;
}

/** The regions of a page. A heading can only begin a division, and what follows it is in that. */
function inDivisions(parts: readonly Part[]): string {
	let isOpen = false;
	const all = parts.map(({ isHead, xml }, i) => {
		// Headings that follow one another are those of the same one.
		if (!isHead || parts[i - 1]?.isHead) return xml;
		const begin = `${isOpen ? '        </div>\n' : ''}        <div>\n`;
		isOpen = true;
		return begin + xml;
	});
	return all.join('\n') + (isOpen ? '\n        </div>' : '');
}

/** `wholeWords`: say of a line where it goes on with the last word of the one before it, and leave out the mark there. */
export function joinTei(
	pages: readonly Page[],
	name: string,
	now: Date,
	wholeWords = false,
): string {
	const written = pages.map((page, p) => ({
		page,
		id: `page_${p + 1}`,
		...onScan(page),
	}));
	const models = [...new Set(written.flatMap(({ blocks }) => modelsOf(blocks)))];

	const surfaces = written.map(({ page, id, size, area, turn, blocks }) => {
		// How far the writing is turned clockwise.
		const rotate = turn ? 360 - turn : null;
		const zones = blocks.flatMap((block, b) => {
			const rect = blockRect(block);
			if (!rect) return [];
			const lines = block.lines.flatMap(({ place }, l) =>
				place
					? [`        <zone xml:id="${id}_block_${b + 1}_line_${l + 1}"${zone(place.rect)}/>`]
					: [],
			);
			const own = `<zone xml:id="${id}_block_${b + 1}"${attributes({ type: block.cls ? asType(block.cls) : 'region', rotate })}${zone(rect)}`;
			return lines.length
				? [`      ${own}>\n${lines.join('\n')}\n      </zone>`]
				: [`      ${own}/>`];
		});
		return `    <surface xml:id="${id}"${zone(area)}>${described(page.about)}
      <graphic${attributes({ url: page.source ?? page.name, width: `${size.width}px`, height: `${size.height}px` })}/>
${zones.join('\n')}
    </surface>`;
	});

	const text = written.map(({ page, id, blocks }) => {
		const parts = blocks
			.map((block, b) => ({ block, b }))
			.filter(({ block }) => block.lines.length > 0)
			.map(({ block, b }): Part => {
				const facs = blockRect(block) ? `#${id}_block_${b + 1}` : null;
				const table = blockRows(block);
				if (table) {
					const rows = block.lines.map((line) => {
						const cells = taggedCells(line, table[0]!.length);
						const inside = cells.map((words) => `<cell>${words}</cell>`).join('');
						return `          <row>${inside}</row>`;
					});
					const xml = `        <table${attributes({ facs })}>\n${rows.join('\n')}\n        </table>`;
					return { isHead: false, xml };
				}
				const {
					name,
					type = block.cls,
					place,
				} = ELEMENTS.get(classKey(block.cls)) ?? { name: 'ab' };
				const cuts = wholeWords ? cutLinesOf(block) : [];
				const lines = block.lines.map((line, l) => {
					const { goesOnWith, ...cut } = cuts[l] ?? {};
					const { text: words, place, tags } = withoutMark(line, cut);
					const about = attributes({
						facs: place ? `#${id}_block_${b + 1}_line_${l + 1}` : null,
						n: l + 1,
						break: goesOnWith ? 'no' : null,
					});
					// No blank before it either: not every program knows what it says.
					return `${goesOnWith ? '' : `${l > 0 ? '\n' : ''}          `}<lb${about}/>${tagged(words, tags)}`;
				});
				const xml = `        <${name}${attributes({ type: type && asType(type), place, facs })}>
${lines.join('')}
        </${name}>`;
				return { isHead: name === 'head', xml };
			});
		return `      <div type="page">
        <pb${attributes({ facs: `#${id}`, n: numberOf(page) })}/>
${parts.length ? inDivisions(parts) : '        <p/>'}
      </div>`;
	});

	return `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc>
      <titleStmt><title>${escapeXml(name)}</title></titleStmt>
      <publicationStmt><p>Machine transcription written by RA-ATR on ${now.toISOString().slice(0, 10)}.</p></publicationStmt>
      <sourceDesc><p>${escapeXml([...new Set(pages.map((page) => page.source ?? page.name))].join(', '))}</p></sourceDesc>
    </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ra-atr" version="1">
          <label>RA-ATR</label>${models.map((model) => `\n          <desc>${escapeXml(model)}</desc>`).join('')}
        </application>
      </appInfo>
    </encodingDesc>
  </teiHeader>
  <facsimile>
${surfaces.join('\n')}
  </facsimile>
  <text>
    <body>
${text.join('\n')}
    </body>
  </text>
</TEI>
`;
}
