/** hOCR 1.2 (https://kba.github.io/hocr-spec/1.2/): a web page that keeps where the text was. */
import { blockRect, isPicture, modelsOf, onScan, writtenBlocks } from '../blocks.ts';
import type { Page, Rect } from '../page.ts';
import { attributes, escapeXml } from '../xml.ts';

const bbox = ({ x, y, w, h }: Rect) => `bbox ${x} ${y} ${x + w} ${y + h}`;

function pageBody(page: Page, p: number): string {
	const { area, turn, blocks } = onScan(page, { estimates: true });
	// How far the line is turned the other way.
	const angle = turn ? `; textangle ${turn}` : '';
	const image = page.name.replaceAll('"', "'");
	const body = blocks.map((block, b) => {
		const id = `${p}_${b + 1}`;
		const rect = blockRect(block);
		const place = { title: rect ? bbox(rect) : null, 'data-class': block.cls };
		if (block.lines.length === 0 && isPicture(block))
			return `      <div${attributes({ class: 'ocr_photo', id: `block_${id}`, ...place })}></div>`;
		const lines = block.lines.map((line, l) => {
			const about = [
				line.place && `${bbox(line.place.rect)}${angle}`,
				line.confidence !== null && `x_wconf ${Math.round(line.confidence * 100)}`,
			];
			const title = about.filter(Boolean).join('; ') || null;
			return `          <span${attributes({ class: 'ocr_line', id: `line_${id}_${l + 1}`, title, 'data-place': line.place?.isEstimate ? 'estimated' : null })}>${escapeXml(line.text)}</span>`;
		});
		return `      <div${attributes({ class: 'ocr_carea', id: `block_${id}`, ...place })}>
        <p class="ocr_par" id="par_${id}">
${lines.join('<br/>\n')}
        </p>
      </div>`;
	});
	const title = `image "${image}"; ${bbox(area)}; ppageno ${p - 1}`;
	return `    <div${attributes({ class: 'ocr_page', id: `page_${p}`, title })}>
${body.join('\n')}
    </div>`;
}

export function joinHocr(pages: readonly Page[], name: string): string {
	const models = [...new Set(pages.flatMap((page) => modelsOf(writtenBlocks(page))))];
	const system = ['RA-ATR', ...models].join('; ');
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head>
    <meta charset="utf-8"/>
    <title>${escapeXml(name)}</title>
    <meta${attributes({ name: 'ocr-system', content: system })}/>
    <meta name="ocr-capabilities" content="ocr_page ocr_carea ocr_par ocr_line ocr_photo"/>
    <meta name="ocr-number-of-pages" content="${pages.length}"/>
  </head>
  <body>
${pages.map((page, i) => pageBody(page, i + 1)).join('\n')}
  </body>
</html>
`;
}
