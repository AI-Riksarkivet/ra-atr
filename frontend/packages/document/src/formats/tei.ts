/** TEI P5 (https://tei-c.org/), for editions: the text, and beside it where on which image every part stands. */
import { blockRect, blockRows, classKey, modelsOf, onScan } from '../blocks.ts';
import type { Page, Rect } from '../page.ts';
import { attributes, escapeXml } from '../xml.ts';

const numberOf = ({ pageNumber, part }: Page): string | undefined =>
	pageNumber === undefined ? undefined : [pageNumber, part?.side].filter(Boolean).join(' ');

const zone = (rect: Rect) =>
	attributes({ ulx: rect.x, uly: rect.y, lrx: rect.x + rect.w, lry: rect.y + rect.h });

export function joinTei(pages: readonly Page[], name: string, now: Date): string {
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
			const own = `<zone xml:id="${id}_block_${b + 1}"${attributes({ type: block.cls ?? 'region', rotate })}${zone(rect)}`;
			return lines.length
				? [`      ${own}>\n${lines.join('\n')}\n      </zone>`]
				: [`      ${own}/>`];
		});
		return `    <surface xml:id="${id}"${zone(area)}>
      <graphic${attributes({ url: page.source ?? page.name, width: `${size.width}px`, height: `${size.height}px` })}/>
${zones.join('\n')}
    </surface>`;
	});

	const text = written.map(({ page, id, blocks }) => {
		const parts = blocks
			.map((block, b) => ({ block, b }))
			.filter(({ block }) => block.lines.length > 0)
			.map(({ block, b }) => {
				const facs = blockRect(block) ? `#${id}_block_${b + 1}` : null;
				const table = blockRows(block);
				if (table) {
					const rows = table.map((cells) => {
						const inside = cells.map((words) => `<cell>${escapeXml(words)}</cell>`).join('');
						return `          <row>${inside}</row>`;
					});
					return `        <table${attributes({ facs })}>\n${rows.join('\n')}\n        </table>`;
				}
				const plain = ['', 'text'].includes(classKey(block.cls));
				const lines = block.lines.map(({ text: words, place }, l) => {
					const line = place ? `#${id}_block_${b + 1}_line_${l + 1}` : null;
					return `          <lb${attributes({ facs: line, n: l + 1 })}/>${escapeXml(words)}`;
				});
				return `        <${plain ? 'p' : 'ab'}${attributes({ type: plain ? null : block.cls, facs })}>
${lines.join('\n')}
        </${plain ? 'p' : 'ab'}>`;
			});
		return `      <div type="page">
        <pb${attributes({ facs: `#${id}`, n: numberOf(page) })}/>
${parts.length ? parts.join('\n') : '        <p/>'}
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
