/**
 * The form in which a model of any maker is asked to answer, for ra-atr to show what it wrote region by region: with the
 * kind and the place of each, a text by its lines, and a table by its rows and cells. `json.ts` reads the answers.
 *
 * It is said twice. The words describe it, for every server passes these on. The schema goes along for the servers that
 * can hold a model to it, letter by letter. Both stand in the guide (`docs/getting-started/other-models.md`), so whoever
 * serves a model of their own knows what to give.
 *
 * What a region is comes first, then where it stands, and its text last: so it is on the page while its text is written.
 */
import schema from './page-regions.schema.json' with { type: 'json' };

export const SCHEMA = schema;

/**
 * The words, behind what the model is asked to read. They say how far to count, because not every model knows what to do
 * with a thousandth: asked for "thousandths", Qwen3.5-4B wrote shares of 1 on 16 of 35 pages.
 */
export const AS_REGIONS = `Answer with JSON and nothing else: an object with "regions", a list with one object for each part of the page that stands by itself, such as a heading, a paragraph, a table, or a note in the margin. Each object has, in this order:
- "kind": one of Title, Section-header, Text, List-item, Table, Caption, Footnote, Page-header, Page-footer, Formula, Picture
- "box": where it stands, as [left, top, right, bottom] in whole numbers from 0 to 1000, where 1000 is the whole width or height of the picture
- "lines": its text, a list with one string for each line on the page. A Table has "rows" instead: a list of its rows, each a list with one string for each cell`;

/** What a request has besides, as OpenAI's API and most servers after it take it. */
export const HELD_TO_REGIONS = {
	response_format: {
		type: 'json_schema',
		json_schema: { name: 'page', strict: true, schema },
	},
};
