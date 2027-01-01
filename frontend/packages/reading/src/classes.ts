/** What other models call the blocks of a page, by the names of the page readers' classes. */
import type { Found } from './found.ts';

const NAMES: Readonly<Record<string, string>> = {
	Title: 'title doc-title document-title h1',
	'Section-header':
		'section-header section-heading heading sub-title subtitle paragraph-title h2 h3 h4 h5 h6',
	Text: 'text plain-text paragraph p other aside-text complex-block form abstract content span pre blockquote',
	'List-item': 'list-item list list-group ordered-list unordered-list ul ol li',
	Table: 'table otsl table-body',
	Caption:
		'caption image-caption table-caption figure-caption chart-caption figure-title table-title figcaption',
	Footnote: 'footnote page-footnote table-footnote image-footnote vision-footnote',
	Marginalia: 'marginalia marginal-note margin-note sidenote',
	'Page-header': 'page-header header',
	'Page-footer': 'page-footer footer',
	'Page-number': 'page-number number',
	Picture:
		'picture image figure diagram img header-image footer-image chemical-block logo signature',
	Photograph: 'photograph photo',
	Drawing: 'drawing illustration sketch engraving',
	Map: 'map',
	Seal: 'seal',
	Stamp: 'stamp',
	Chart: 'chart',
	Formula: 'formula equation equation-block display-formula interline-equation math',
	Code: 'code code-block algorithm',
	TOC: 'toc table-of-contents document-index',
	Bibliography: 'bibliography reference references reference-content',
};

const CLASSES: ReadonlyMap<string, string> = new Map(
	Object.entries(NAMES).flatMap(([cls, names]) => names.split(' ').map((name) => [name, cls])),
);

/** The class of what a model calls `kind`: `sub_title`, `Section-Header`, `section_header_level_1`; else undefined. */
export const classOf = (kind: string): string | undefined =>
	CLASSES.get(
		kind
			.trim()
			.toLowerCase()
			.replace(/[\s_]+/g, '-')
			.replace(/\+$|-level-\d+$/, ''),
	);

const HEADING = /^\s*(#{1,6})\s/;

/** The class of a block with a heading's mark. Some call every heading a title, and others none: the mark says how large. */
export function asHeading(
	cls: string,
	text: string,
	before: readonly Pick<Found, 'cls'>[],
): string {
	const mark = /^(?:Title|Section-header)$/.test(cls) && HEADING.exec(text)?.[1];
	if (!mark) return cls;
	if (mark !== '#') return 'Section-header';
	return before.some((block) => block.cls === 'Title') ? cls : 'Title';
}
