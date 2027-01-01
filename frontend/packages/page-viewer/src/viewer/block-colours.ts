/**
 * A block's colour says what kind of block it is, on the page and in the text beside it. The hues are the
 * workbench's, chosen there to stay apart for a colour-blind reader and to stand at 3:1 or more on paper. Its blue is
 * left out: blue is what the stage draws the line under the pointer and the chosen one in
 * (`#lib/gpu/draw/shape-layer.ts`), and a block of plain text in the same blue would look chosen.
 */
/** The hues that marks are drawn in, `#rrggbb` each. Amber, a marker pen's, is no block's by its kind. */
export const HUES = {
	teal: '#00906f',
	green: '#008a17',
	amber: '#e0a020',
	ochre: '#b57a00',
	orange: '#d9541a',
	magenta: '#d9458a',
	violet: '#6a4ce2',
} as const;

/** By the kinds that the page reader knows (`classKey` of `@ra-atr/document`). */
const BY_KIND: ReadonlyMap<string, string> = new Map([
	['title', HUES.orange],
	['section-header', HUES.orange],
	['list-item', HUES.green],
	['toc', HUES.green],
	['table', HUES.violet],
	['picture', HUES.magenta],
	['photograph', HUES.magenta],
	['drawing', HUES.magenta],
	['map', HUES.magenta],
	['seal', HUES.magenta],
	['stamp', HUES.magenta],
	['chart', HUES.magenta],
	['formula', HUES.magenta],
	['code', HUES.magenta],
	['caption', HUES.ochre],
	['footnote', HUES.ochre],
	['marginalia', HUES.ochre],
	['bibliography', HUES.ochre],
	['page-header', HUES.ochre],
	['page-footer', HUES.ochre],
	['page-number', HUES.ochre],
]);

/** The colours that blocks are drawn in. */
export interface BlockColours {
	/** `#rrggbb` for all of them; null: each in the colour of its kind. */
	readonly colour: string | null;
	/** The kinds that have a colour of their own, whatever the others are drawn in. */
	readonly kinds: Readonly<Record<string, string>>;
}

/** `#rrggbb` for a kind of block; one that is not known, and a region without a class, is drawn as plain text. */
export const blockColour = (kind: string, { colour, kinds }: BlockColours): string =>
	Object.hasOwn(kinds, kind) ? kinds[kind]! : (colour ?? BY_KIND.get(kind) ?? HUES.teal);

/** `#rrggbb` as the number the GPU's style table is written from (`#lib/gpu/labels/style.ts` `colourWord`). */
export const rgbOf = (hex: string): number => Number.parseInt(hex.slice(1), 16);
