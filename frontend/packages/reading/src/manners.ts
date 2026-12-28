/**
 * How a model behind OpenAI's API is asked for what stands on a picture. In which form it answers nobody has to know
 * beforehand (`answer.ts`), but many models read well only when they are asked in the words that they were trained with,
 * and write nonsense when they are asked in others.
 *
 * The page readers of this project have an ask of their own. The words for the models in `KNOWN` are from their authors'
 * descriptions, and each was tried on pages of print and of handwriting. Any other model is asked in words of ours.
 */
import { PROMPT } from './dialect.ts';
import { AS_REGIONS, HELD_TO_REGIONS } from './regions.ts';

/** A model as a server has it: under which name, and from which repository or folder, where it says that. */
export interface Named {
	name: string;
	root?: string | undefined;
}

type Fields = Readonly<Record<string, unknown>>;

export interface Manner {
	/** What a request for a picture has, given as an address of its data; `asTable`: the picture shows one table. */
	ask(picture: string, asTable: boolean): Fields;
	/** What it has besides, where the server takes it. */
	besides: Fields;
	/** The longer side that a picture is given with at the most; unset: as it is. */
	side?: number;
	/** What the answer about a table begins with: it is given to the model, which goes on from there. */
	tableBegun?: string;
	/** What of it a person has chosen, for all but tables; undefined where that is nothing. */
	own?: OwnPrompt;
}

/** The longest answer: what the authors of the page readers give theirs, and more than a page of others has. */
const LONGEST = { logprobs: true, max_tokens: 9000 };

/**
 * The page readers. Greedy, and with the marks of the answer kept. What is left out here, a penalty on repeats for one,
 * the server takes from the settings that the model's authors published with it (`generation_config.json`).
 *
 * Of a table the beginning is given. Where that says that the table begins matters little, for the picture is no larger
 * than that.
 */
const TABLE_BEGUN = '<x_0.001><y_0.001>\\begin{tabular';
export const OURS: Manner = {
	ask: (picture, asTable) => ({
		messages: [
			{
				role: 'user',
				content: [
					{ type: 'text', text: PROMPT },
					{ type: 'image_url', image_url: { url: picture } },
				],
			},
			...(asTable ? [{ role: 'assistant', content: TABLE_BEGUN }] : []),
		],
		...(asTable && {
			add_generation_prompt: false,
			continue_final_message: true,
			/** For servers with the authors' rule against repeats: else a row of empty cells ends early (`PUBLISHED`). */
			vllm_xargs: { no_repeat_ngram_size: 20 },
		}),
		temperature: 0,
		top_k: 1,
		skip_special_tokens: false,
	}),
	besides: LONGEST,
	tableBegun: TABLE_BEGUN,
};

/** The longer side of a picture for others: more makes them slower, and few of them read better for it. */
const SIDE = 2048;

const WORDS = `Read the text on this page and write it down as Markdown, in the order in which a person would read it.
Keep the spelling, the abbreviations, and the line breaks of the page. Do not translate, correct or explain anything. Write tables as HTML.
Answer with nothing but the text.`;
const TABLE_WORDS = `Read this table and write it down as an HTML table, row by row.
Keep the spelling and the abbreviations. Leave a cell empty where nothing stands in it. Do not translate, correct or explain anything.
Answer with nothing but the table.`;

/** The same for one that is asked for regions: how it is to answer stands in words of its own behind these. */
const BY_REGIONS = {
	words: `Read the text on this page and write down all of it, in the order in which a person would read it.
Keep the spelling, the abbreviations, and the line breaks of the page. Do not translate, correct or explain anything.`,
	tableWords: `Read this table and write down all of it, row by row.
Keep the spelling and the abbreviations. Leave a cell empty where nothing stands in it. Do not translate, correct or explain anything.`,
};
/** So many times as long is its answer, with the places and the signs of JSON. */
const LONGER = 2;

interface Known {
	name: RegExp;
	/** What it is asked; empty: it is given the picture alone. */
	words: string;
	/** What it is asked for a table; unset: the same. */
	tableWords?: string;
	side?: number;
	/** What every request has: some answer with marks that a server leaves out unless it is told not to. */
	always?: Fields;
}

const WITH_MARKS = { skip_special_tokens: false };

/** By their names, the first that fits. */
const KNOWN: readonly Known[] = [
	{ name: /lightonocr-[3-9]/, words: 'grounding' },
	{ name: /lightonocr/, words: '', side: 1540 },
	{
		name: /deepseek-ocr/,
		words: '<|grounding|>Convert the document to markdown.',
		// The numbers are for a server that was started with the authors' ban on repeats. Tables may have them.
		always: {
			...WITH_MARKS,
			vllm_xargs: { ngram_size: 30, window_size: 90, whitelist_token_ids: [128821, 128822] },
		},
	},
	{
		name: /unlimited-ocr-2/,
		words: '<PAGE><image>Multi page parsing.',
		always: { ...WITH_MARKS, vllm_xargs: { ngram_size: 35, window_size: 1024 } },
	},
	{
		name: /unlimited-ocr/,
		words: '<image>document parsing.',
		always: { ...WITH_MARKS, vllm_xargs: { ngram_size: 35, window_size: 128 } },
	},
	{ name: /docling/, words: 'Convert this page to docling.', always: WITH_MARKS },
	{
		name: /surya/,
		words:
			'OCR this image to HTML. Each block is a div with data-label and data-bbox (x0 y0 x1 y1, normalized 0-1000).',
	},
	{
		name: /dots[.-]?m?ocr/,
		words: `Please output the layout information from the PDF image, including each layout element's bbox, its category, and the corresponding text content within the bbox.

1. Bbox format: [x1, y1, x2, y2]

2. Layout Categories: The possible categories are ['Caption', 'Footnote', 'Formula', 'List-item', 'Page-footer', 'Page-header', 'Picture', 'Section-header', 'Table', 'Text', 'Title'].

3. Text Extraction & Formatting Rules:
    - Picture: For the 'Picture' category, the text field should be omitted.
    - Formula: Format its text as LaTeX.
    - Table: Format its text as HTML.
    - All Others (Text, Title, etc.): Format their text as Markdown.

4. Constraints:
    - The output text must be the original text from the image, with no translation.
    - All layout elements must be sorted according to human reading order.

5. Final Output: The entire output must be a single JSON object.`,
	},
	{ name: /glm-ocr/, words: WORDS, tableWords: 'Table Recognition:' },
	{ name: /olmocr/, words: WORDS, tableWords: TABLE_WORDS, side: 1288 },
	{ name: /chandra|churro/, words: WORDS, tableWords: TABLE_WORDS },
];

const namesOf = ({ name, root }: Named): string[] =>
	[name, root ?? ''].map((it) => it.split('/').at(-1)!.toLowerCase().replaceAll('_', '-'));
const knownAs = (model: Named): Known | undefined => {
	const names = namesOf(model);
	return KNOWN.find(({ name }) => names.some((it) => name.test(it)));
};

/** What the names of this project's page readers have in them; `nemotron` alone is what our guide calls the one for print. */
const OUR_NAMES = /^nemotron$|swemotron|nemotron.*parse/;

/** Whether a model is a page reader of this project, by its names; undefined: they do not tell. */
export function isOurs(model: Named): boolean | undefined {
	if (namesOf(model).some((name) => OUR_NAMES.test(name))) return true;
	return knownAs(model) ? false : undefined;
}

/** The words that a model is asked in, unless a person writes others. */
export interface Words {
	/** Empty where it is given the picture alone. */
	words: string;
	/** The model is known: these are its authors' words, or it was found to read well with ours. */
	isKnown: boolean;
}

/** Null for a page reader of this project: it knows no words but its own. `asRegions`: as in `OwnPrompt`. */
export function wordsFor(model: Named, asRegions = false): Words | null {
	if (isOurs(model)) return null;
	const known = knownAs(model);
	const ours = asRegions ? BY_REGIONS.words : WORDS;
	return { words: known?.words ?? ours, isKnown: !!known };
}

/** What a person has a model be asked, where that is not the usual. */
export interface OwnPrompt {
	/** In place of the usual words; empty: it is given the picture alone. */
	words?: string;
	/** It is to answer region by region (`regions.ts`). A model that is known has a form of its own, and keeps to it. */
	asRegions?: true;
}

/** How a model that is no page reader of this project is asked. */
export function mannerOf(model: Named, { words, asRegions }: OwnPrompt = {}): Manner {
	const known = knownAs(model);
	const isHeld = !!asRegions && !known;
	const ofPage = words ?? wordsFor(model, isHeld)?.words ?? WORDS;
	const generally = isHeld ? BY_REGIONS.tableWords : TABLE_WORDS;
	const ofTable = known ? (known.tableWords ?? ofPage) : generally;
	return {
		ask: (picture, asTable) => {
			const asked = asTable ? ofTable : ofPage;
			const text = isHeld ? `${asked.trim()}\n\n${AS_REGIONS}`.trimStart() : asked;
			return {
				messages: [
					{
						role: 'user',
						content: [
							{ type: 'image_url', image_url: { url: picture } },
							...(text.trim() ? [{ type: 'text', text }] : []),
						],
					},
				],
				...known?.always,
			};
		},
		besides: {
			temperature: 0,
			...LONGEST,
			// What a general model thinks before it answers makes a page take minutes. Some cannot but think, if only little.
			...(!known && { chat_template_kwargs: { enable_thinking: false }, reasoning_effort: 'low' }),
			...(isHeld && { ...HELD_TO_REGIONS, max_tokens: LONGER * LONGEST.max_tokens }),
		},
		side: known?.side ?? SIDE,
		...((words !== undefined || isHeld) && {
			own: { ...(words !== undefined && { words }), ...(isHeld && { asRegions: true }) },
		}),
	};
}

/** What the names of models that read, or take pictures at all, have in them. */
const SEEMS_TO_READ = /htr|ocr|vl\b|vision/i;

/**
 * Which of a server's models reads: the wanted one, else a page reader of this project, else one that is known, else one
 * that seems to. Some servers offer all that are on a computer, and most of those only take text.
 */
export const readerAmong = <T extends Named>(
	models: readonly T[],
	wanted?: string,
): T | undefined =>
	models.find(({ name }) => name === wanted) ??
	models.find((model) => isOurs(model)) ??
	models.find((model) => knownAs(model)) ??
	models.find(({ name }) => SEEMS_TO_READ.test(name)) ??
	models[0];
