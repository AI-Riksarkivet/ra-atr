/**
 * What the server hands to the app in the chat beside the text for the model: what was read of a scan, of which the app
 * makes the pages that it shows (`reading.ts`), the picture of a page, and what the model wants shown in the app.
 *
 * It goes in the `_meta` of a tool's answer, which a chat passes on to the app and keeps from its model. MCP has a place
 * for a program's data too, `structuredContent`, but Claude Code gives its model that and drops the text.
 */
import * as z from 'zod/v4';

/** Where in an answer's `_meta` they are. */
export const READING = 'se.riksarkivet.ra-atr/reading';
export const PIECE = 'se.riksarkivet.ra-atr/piece';
export const ORDER = 'se.riksarkivet.ra-atr/order';

const certainty = z.number().min(0).max(1);
const box = z
	.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
	.describe('In pixels of the page’s picture');

const word = z.object({
	certainty: certainty.describe('How sure the model was of it'),
	near: z
		.tuple([z.number(), z.number(), z.number(), z.number()])
		.optional()
		.describe(
			'About where it stands (x, y, width, height), from where the model looked while it wrote it: where to look for its ink',
		),
	looked: z
		.array(z.number())
		.optional()
		.describe('Where the model looked: the middle of each spot and its share, x, y, share, …'),
});

const line = z.object({
	text: z.string().describe('A row of a table has a tab between its cells'),
	certainty: certainty
		.optional()
		.describe('How sure the model was of the text, 0 to 1: the mean of its words'),
	words: z.array(word).optional().describe('What is known of each word, in their order'),
	box: box.optional().describe('Where the line stands; most models only say it of the block'),
	polygon: z.array(z.number()).optional().describe('Its outline: x, y, x, y, …'),
});

const block = z.object({
	kind: z.string().optional().describe('Text, Title, Table, Page-header and so on'),
	name: z.string().optional().describe('What a model without such kinds calls it'),
	box: box.nullable().describe('Null for a block that the model did not get to the end of'),
	lines: z.array(line),
});

export const partSchema = z
	.object({ rect: box, turn: z.literal([0, 90, 180, 270]) })
	.describe('The part of the scan that is the page, and how far it was turned clockwise');

const page = z.object({
	side: z.enum(['left', 'right']).optional().describe('Which page of an opening it is'),
	part: partSchema.optional(),
	width: z.number(),
	height: z.number(),
	picture: z
		.string()
		.optional()
		.describe('The address of the page’s picture, for one of the archive’s'),
	spot: z
		.tuple([z.number(), z.number()])
		.optional()
		.describe('How large each spot is that the model looked at: width, height'),
	isComplete: z.boolean().describe('Whether the model got to the end of the page'),
	blocks: z.array(block).describe('In reading order'),
});

export const readingSchema = z.object({
	scan: z.object({
		name: z.string().describe('What it can be asked for by'),
		width: z.number(),
		height: z.number(),
		volume: z
			.object({
				id: z.string(),
				title: z.string(),
				reference: z.string().optional(),
				date: z.string().optional(),
				scan: z.number().describe('The scan’s number in the volume'),
				before: z
					.number()
					.optional()
					.describe('The number of the scan before it; none: it is the first'),
				after: z.number().optional().describe('The number of the next scan; none: it is the last'),
			})
			.optional(),
		picture: z.string().optional().describe('The address of the whole scan’s picture'),
	}),
	model: z.string().describe('What has read it'),
	pages: z.array(page),
	notes: z.array(z.string()).describe('What went otherwise than one would think'),
});

/** A part of a picture's file: a chat hands on only so much at once. */
export const pieceSchema = z.object({
	mimeType: z.string(),
	width: z.number().describe('Of the whole picture, in pixels'),
	height: z.number(),
	data: z.string().describe('Base64; the pieces can be put behind each other as they are'),
	next: z.number().optional().describe('Where the next piece begins; unset behind the last one'),
});

export type PicturePiece = z.infer<typeof pieceSchema>;
export type Reading = z.infer<typeof readingSchema>;
export type ReadPage = Reading['pages'][number];
export type ReadBlock = ReadPage['blocks'][number];
export type ReadLine = ReadBlock['lines'][number];
export type ReadWord = z.infer<typeof word>;

/** What a model can have shown in a reader that is open. */
export const wantedSchema = z.object({
	scan: z
		.number()
		.int()
		.min(1)
		.optional()
		.describe('Go to this scan of the same volume: it is read, and you get its text'),
	side: z.enum(['left', 'right']).optional().describe('Open this page of an open book'),
	find: z
		.array(z.string())
		.max(100)
		.optional()
		.describe(
			'Mark these words or passages, each as it stands in the text, and go to the first of them; [] marks nothing any more. Old spellings of them count too, unless they are given in quotation marks, and with a ~ behind it (Nils~) similar words as well',
		),
	line: z
		.number()
		.int()
		.min(1)
		.optional()
		.describe('Go to the line with this number, which the user sees beside the text'),
	region: z.number().int().min(1).optional().describe('Go to the region with this number'),
	draw: z
		.enum(['regions', 'lines', 'words', 'attention', 'nothing'])
		.optional()
		.describe(
			'What is drawn over the page; attention: where the model looked while it wrote each word',
		),
	colour: z
		.string()
		.regex(/^#[\da-fA-F]{6}$/)
		.optional()
		.describe('The colour of what is marked, or else of what is drawn: #rrggbb'),
});

/** What the reader says of it once it has shown it, for the model; `id`: which order it answers. */
export const shownSchema = z.object({
	id: z.number(),
	text: z.string(),
	isError: z.boolean().optional(),
});

/** The answer to a reader that asks what it is to show. */
export const orderSchema = z.object({
	/** Unset: nothing has come up. */
	order: z.object({ id: z.number(), wanted: wantedSchema }).optional(),
	/** Another reader of the same name asks now, or there are too many of them: this one asks no more. */
	isOver: z.boolean().optional(),
});

export type Wanted = z.infer<typeof wantedSchema>;
export type Shown = z.infer<typeof shownSchema>;
export type Order = NonNullable<z.infer<typeof orderSchema>['order']>;

/** What a reader is called. Nobody can guess it: whoever knows it can have something shown there. */
export const READER_NAME = /^[\da-f]{16}$/;

/**
 * Tells the model which reader its answer is shown in. The reader finds its own name there too: some chats hand on nothing
 * of an answer but its text.
 */
export const inReader = (name: string): string =>
	`It is open in reader ${name}: show_in_reader shows the user a place in it, or another scan. read_page would open one more reader.`;

/** The name of the reader that the text says it is shown in. */
export const readerIn = (text: string): string | null =>
	Array.from(text.matchAll(/\breader ([\da-f]{16})\b/g)).at(-1)?.[1] ?? null;
