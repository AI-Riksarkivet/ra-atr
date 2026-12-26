/** The MCP server: its tools, and what they are told to a model as. */
import type { McpUiToolMeta } from '@modelcontextprotocol/ext-apps';
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { findVolume } from '@ra-atr/reading';
import {
	McpServer,
	type CallToolResult,
	type McpServerOptions,
	type ServerContext,
} from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import about from '../package.json' with { type: 'json' };
import { mayShowApps, onlyWithApps, READER, serveApp } from './app.ts';
import { picturesIn } from './folders.ts';
import type { PageReader } from './model-server.ts';
import type { OpenReaders } from './open-readers.ts';
import { pieceOf } from './page-picture.ts';
import { readScan, type Ask } from './read.ts';
import { textOf } from './reading.ts';
import { inWords, Refusal } from './refusal.ts';
import { findScan, isOfArchive, rangesIn, scanOfFile, type Scan } from './scans.ts';
import { timed } from './telemetry.ts';
import {
	inReader,
	ORDER,
	partSchema,
	PIECE,
	READER_NAME,
	READING,
	shownSchema,
	wantedSchema,
} from './wire.ts';

export interface Reads {
	/** What reads, once it is known. */
	reader: () => Promise<PageReader>;
	/** Whose pictures may be read. */
	folders: readonly string[];
	/** The page of the app that a chat shows; null: there is none, and everything goes by text. */
	app: string | null;
	/** The readers that are open in chats; null: a model cannot have anything shown in one. */
	readers?: OpenReaders | null;
	/** What else a client can ask for: how to work with readings. */
	extensions?: McpServerOptions['extensions'];
}

const INSTRUCTIONS = `Reads scanned pages, handwritten or printed, that nobody has transcribed. It does not search: the image IDs and reference codes of Riksarkivet's scans come from elsewhere, such as Riksarkivet's own MCP server (ra-mcp).`;

/** Every so often a client hears that the reading goes on: one that hears nothing for a minute gives up. */
const NEWS_EVERY_MS = 2000;

/** Tells the client how far it is, if it wants to know, until `stop`: at first only what is being done. */
function newsFor(
	{ mcpReq }: ServerContext,
	doing = 'Reading',
): { written(characters: number): void; stop(): void } {
	const progressToken = mcpReq._meta?.progressToken;
	let characters = 0;
	const from = performance.now();
	const tell = () => {
		const progress = Math.round((performance.now() - from) / 1000);
		const message = characters > 0 ? `${characters} characters so far` : doing;
		const params = { progressToken: progressToken!, progress, message };
		// Whether it arrives is not what the reading depends on.
		mcpReq.notify({ method: 'notifications/progress', params }).catch(() => {});
	};
	const timer = progressToken === undefined ? undefined : setInterval(tell, NEWS_EVERY_MS);
	return {
		written: (many) => (characters = many),
		stop: () => clearInterval(timer),
	};
}

const inText = (text: string): CallToolResult => ({ content: [{ type: 'text', text }] });

/** The tool's work, with every failure said in words that somebody can go on from. */
const answering =
	<Args>(work: (args: Args, ctx: ServerContext) => Promise<CallToolResult>) =>
	async (args: Args, ctx: ServerContext): Promise<CallToolResult> => {
		try {
			return await work(args, ctx);
		} catch (error) {
			// The client has gone: nobody hears it.
			if (ctx.mcpReq.signal.aborted) throw error;
			const words = inWords(error);
			if (!words) console.error('ra-atr-mcp:', error);
			const unforeseen =
				'Something went wrong in this server that nobody foresaw. Its log says what.';
			return { ...inText(words ?? unforeseen), isError: true };
		}
	};

/** At most so many names are listed: more than that nobody chooses from. */
const MOST_NAMES = 500;

async function scansOf(source: string | undefined, folders: readonly string[]): Promise<string> {
	if (source === undefined || !isOfArchive(source)) {
		if (folders.length === 0 || source !== undefined)
			throw new Refusal(
				'Say which volume: by its reference code (SE/KrA/0082/I/1), or by its image ID (A0065848).',
			);
		const names = await picturesIn(folders);
		if (names.length === 0) return 'There are no pictures in the folders that can be read here.';
		const more = names.length - MOST_NAMES;
		return [...names.slice(0, MOST_NAMES), ...(more > 0 ? [`… and ${more} more`] : [])].join('\n');
	}
	const { volume } = await findVolume(source);
	const { id, title, reference, date, pages } = volume;
	const described = [title, reference, date].filter(Boolean).join(', ');
	return `${described} (${id})\n${pages.length} scans: ${rangesIn(pages.map(({ number }) => number))}`;
}

/** The tools that a model cannot use, or not without the app. */
const WITH_APP = ['open_reader', 'show_in_reader', 'read_picture', 'page_picture', 'what_to_show'];

export function createServer({
	reader,
	folders,
	app,
	readers = null,
	extensions,
}: Reads): McpServer {
	const server = new McpServer(
		{ name: 'ra-atr', title: 'ra-atr', version: about.version },
		{
			instructions: INSTRUCTIONS,
			extensions,
			// To nobody, unless whoever runs it has asked for that.
			openTelemetry: true,
			// Neither list changes while the server runs.
			capabilities: {
				tools: { listChanged: false },
				...(app !== null && { resources: { listChanged: false } }),
			},
		},
	);
	const hasFolders = folders.length > 0;
	const annotations = { readOnlyHint: true, idempotentHint: true, openWorldHint: true };
	/** The tool's answer is shown in the app, where there is one. */
	const shown = (more: McpUiToolMeta = {}) => ({
		_meta: app === null ? {} : { ui: { resourceUri: READER, ...more } },
	});

	/** Reads the scan, and tells the client meanwhile that it does. */
	async function read(
		find: () => Promise<Scan>,
		ctx: ServerContext,
		{ side, find: sought }: { side?: Ask['side']; find?: string[] | undefined } = {},
	): Promise<CallToolResult> {
		const news = newsFor(ctx);
		try {
			const [scan, model] = await Promise.all([timed('find scan', find), reader()]);
			const { signal } = ctx.mcpReq;
			const reading = await readScan(scan, model, { side, signal, onwritten: news.written });
			const text = textOf(reading, sought);
			if (app === null || !mayShowApps(server, ctx)) return inText(text);
			return {
				...inText(readers ? `${text}\n\n${inReader(readers.name())}` : text),
				_meta: { [READING]: reading },
			};
		} finally {
			news.stop();
		}
	}

	registerAppTool(
		server,
		'read_page',
		{
			title: 'Read a scan',
			description: `Transcribes a scan from Riksarkivet${hasFolders ? ', or a picture in the user’s folders,' : ''} with a model that reads handwriting and print. A scan of an open book is cut into its left and right page. Takes some seconds a page. "[?]" stands behind words that the model was not sure of.`,
			inputSchema: z.object({
				source: z
					.string()
					.describe(
						`An image ID (A0065848_00010), a reference code (SE/KrA/0082/I/1) or a link that holds one${hasFolders ? '; or a picture’s name as list_scans gives it' : ''}`,
					),
				scan: z
					.number()
					.int()
					.min(1)
					.optional()
					.describe('The number of the scan in its volume, where the source does not say it'),
				side: z
					.enum(['left', 'right'])
					.optional()
					.describe('Read only this page of an open book; without it both are read'),
				find: z
					.array(z.string())
					.max(100)
					.optional()
					.describe(
						'Words or names that the user is looking for, in today’s spelling or an old one: where the chat shows the reader, they are marked there. With a ~ behind it (Nils~) similar words are found too, as the model may have misread a letter; most of these are other words',
					),
			}),
			annotations,
			...shown(),
		},
		answering(({ source, scan, side, find }, ctx) =>
			read(() => findScan({ source, scan }, folders), ctx, { side, find }),
		),
	);

	server.registerTool(
		'list_scans',
		{
			title: 'List scans',
			description: `Says which scans a volume of Riksarkivet’s has${hasFolders ? ', or without a source, which pictures are in the user’s folders' : ''}: their numbers are what read_page takes.`,
			inputSchema: z.object({
				source: hasFolders
					? z.string().optional().describe('A reference code or an image ID; unset: the folders')
					: z.string().describe('A reference code (SE/KrA/0082/I/1) or an image ID (A0065848)'),
			}),
			annotations,
		},
		answering(async ({ source }) => inText(await scansOf(source, folders))),
	);

	if (app === null) return server;
	serveApp(server, app);
	onlyWithApps(server, WITH_APP);

	registerAppTool(
		server,
		'open_reader',
		{
			title: 'Open the reader',
			description:
				'Opens a reader in the chat: the user drops a picture of a page into it, or types an image ID of Riksarkivet’s, and has it read there. It is the way for the user’s own pictures: those that are attached to the chat do not reach this server.',
			inputSchema: z.object({}),
			annotations: { ...annotations, openWorldHint: false },
			...shown({ entrypoints: [{ type: 'global' }, { type: 'thread' }] }),
		},
		async () => {
			const open =
				'The reader is open in the chat. What the user has read there, and what they point at in it, is told to you.';
			return inText(readers ? `${open}\n\n${inReader(readers.name())}` : open);
		},
	);

	registerAppTool(
		server,
		'read_picture',
		{
			title: 'Read a picture',
			description: 'Transcribes the picture that a person has handed in.',
			inputSchema: z.object({
				name: z.string().describe('The name of its file'),
				mimeType: z.string(),
				data: z.string().describe('Base64'),
			}),
			annotations,
			...shown({ visibility: ['app'] }),
		},
		answering(({ name, mimeType, data }, ctx) =>
			read(
				() => scanOfFile(new Blob([Buffer.from(data, 'base64')], { type: mimeType }), name),
				ctx,
			),
		),
	);

	registerAppTool(
		server,
		'page_picture',
		{
			title: 'Fetch a page’s picture',
			description: 'Gives the picture of a page that was read, piece by piece.',
			inputSchema: z.object({
				source: z.string().describe('The scan’s name'),
				part: partSchema.optional(),
				offset: z.number().int().min(0).default(0).describe('Where the piece begins'),
			}),
			annotations,
			...shown({ visibility: ['app'] }),
		},
		answering(async (wanted) => ({
			...inText('A piece of the picture.'),
			_meta: { [PIECE]: await pieceOf(wanted, folders) },
		})),
	);

	if (readers === null) return server;
	const readerName = z.string().regex(READER_NAME);

	server.registerTool(
		'show_in_reader',
		{
			title: 'Show in the reader',
			description:
				'Shows the user a place in a reader that is open in the chat: marks words of the text and goes to them, goes to a line, a region, the other page or another scan, and changes what is drawn over the page and in which colour. With nothing but the reader’s name it shows the whole page. It says what is shown then.',
			inputSchema: wantedSchema.extend({
				reader: readerName.describe('The reader’s name, as the answer said it that opened it'),
			}),
			annotations,
		},
		answering(async ({ reader: name, ...wanted }, ctx) => {
			const news = newsFor(ctx, 'Waiting for the reader');
			try {
				const { text, isError } = await readers.show(name, wanted, ctx.mcpReq.signal);
				return { ...inText(text), ...(isError && { isError }) };
			} finally {
				news.stop();
			}
		}),
	);

	registerAppTool(
		server,
		'what_to_show',
		{
			title: 'Ask what is to be shown',
			description:
				'Waits until there is something to show in the reader, and says what came of the last.',
			inputSchema: z.object({
				names: z.array(readerName).min(1).max(50).describe('All that the reader is called'),
				shown: shownSchema.optional(),
			}),
			annotations: { ...annotations, idempotentHint: false, openWorldHint: false },
			...shown({ visibility: ['app'] }),
		},
		answering(async ({ names, shown }, ctx) => {
			const answer = await readers.ask(names, shown, ctx.mcpReq.signal);
			const order = answer === 'over' ? { isOver: true } : answer ? { order: answer } : {};
			return {
				...inText(order.order ? 'There is something to show.' : 'Nothing has come up.'),
				_meta: { [ORDER]: order },
			};
		}),
	);

	return server;
}
