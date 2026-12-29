/**
 * Claude, a general model of Anthropic's, reads a page with an API key of the person's own. The picture goes to Anthropic,
 * straight from this computer: whoever offers it says so first.
 *
 * It is asked for the regions of the page as any other maker's model is (`regions.ts`), but in pixels of the picture:
 * Claude places things badly in thousandths. So the picture is made to fit first. One that is too large would be made
 * smaller on the way, and every place would be off without a word; it is refused instead.
 */
import type { Size } from '@ra-atr/document';
import type { APIError } from '@anthropic-ai/sdk';
import { splitBlocks, type About, type Finish } from './answer.ts';
import { base64, EndpointError } from './asking.ts';
import type { BlockReader } from './endpoint.ts';
import { regionsIn } from './json.ts';
import type { Pictures } from './pictures.ts';

export const CLAUDE = {
	model: 'claude-opus-5-6',
	name: 'Claude Opus 5.6',
	/** US dollars for a million tokens, of 29 December 2026. */
	price: { input: 4, output: 20 },
} as const;

/** What was used up for a page, as the answer says it. */
export interface Used {
	input: number;
	output: number;
}

/** In US dollars. */
export const costOf = ({ input, output }: Used): number =>
	(input * CLAUDE.price.input + output * CLAUDE.price.output) / 1e6;

/** Claude sees a picture in squares of so many pixels, up to so many of them, and up to a longest side. */
const SQUARE = 28;
const MOST_SQUARES = 4784;
const LONGEST_SIDE = 2576;

const fits = ({ width, height }: Size): boolean => {
	const [across, down] = [Math.ceil(width / SQUARE), Math.ceil(height / SQUARE)];
	return Math.max(across, down) * SQUARE <= LONGEST_SIDE && across * down <= MOST_SQUARES;
};

/** The longer side of a picture of this shape at the largest size that Claude sees as it is. */
export function sideForClaude(size: Size): number {
	const longer = Math.max(size.width, size.height);
	if (fits(size)) return longer;
	let [fitting, tooLong] = [1, longer];
	while (fitting + 1 < tooLong) {
		const side = Math.floor((fitting + tooLong) / 2);
		const scale = side / longer;
		// Rounded up, for whoever draws it may round either way.
		const scaled = { width: Math.ceil(size.width * scale), height: Math.ceil(size.height * scale) };
		if (fits(scaled)) fitting = side;
		else tooLong = side;
	}
	return fitting;
}

const KINDS = [
	'Title',
	'Section-header',
	'Text',
	'List-item',
	'Caption',
	'Footnote',
	'Page-header',
	'Page-footer',
	'Formula',
	'Picture',
];
const TEXTS = { type: 'array', items: { type: 'string' } };

const region = (kinds: readonly string[], text: Record<string, object>) => ({
	type: 'object',
	properties: {
		category: { type: 'string', enum: kinds },
		bbox: { type: 'array', items: { type: 'integer' } },
		...text,
	},
	required: ['category', 'bbox', ...Object.keys(text)],
	additionalProperties: false,
});

/** The names are those that `json.ts` knows for places in pixels. */
const SCHEMA = {
	type: 'object',
	properties: {
		regions: {
			type: 'array',
			items: {
				anyOf: [
					region(KINDS, { lines: TEXTS }),
					region(['Table'], { rows: { type: 'array', items: TEXTS } }),
				],
			},
		},
	},
	required: ['regions'],
	additionalProperties: false,
};

const wordsFor = ({ width, height }: Size, asTable: boolean): string =>
	`${asTable ? 'This picture shows one table from an old document. Transcribe it as one region of the category Table.' : 'Transcribe this page of an archive, by its regions, in the order in which a person reads them. A region is a part that stands by itself, such as a heading, a paragraph, a table, or a note in the margin.'}

- Write exactly what stands there, letter by letter: keep the spelling, the abbreviations and the punctuation of the time, and correct, translate or complete nothing. Where a word cannot be read with certainty, write what it most likely says.
- "lines" has one string for each line on the page. A Table has "rows": one list for each row, with one string for each cell, empty where the cell is.
- "bbox" is where the region stands, as [left, top, right, bottom] in pixels of this picture, which is ${width} wide and ${height} high.
- A page with nothing on it has no regions.`;

/** The text is given on this often at most: it need not come faster than it can be read. */
const TEXT_EVERY_MS = 60;
/** Room for its thoughts and for a full page twice over: what does not fit the form is counted as well. */
const MOST_TOKENS = 64_000;

export interface Claude {
	/** Sent to Anthropic and to nobody else. */
	key: string;
	/** Called with what a page has used up, once it is known. */
	onused?: (used: Used) => void;
}

/** Only whoever reads with it loads the SDK: it is as large as a third of the start page. */
async function clientFor(key: string) {
	const { default: Anthropic } = await import('@anthropic-ai/sdk');
	return {
		// The key is the person's own, and is in their browser only.
		client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 4 }),
		isApiError: (error: unknown): error is APIError => error instanceof Anthropic.APIError,
	};
}

/** What is wrong. The SDK has asked again by then where that could help. */
function problemOf({ status, message, headers, type }: APIError): EndpointError {
	if (status === 401 || status === 402 || status === 403 || type === 'billing_error')
		return new EndpointError('claudeKey', message);
	if (status === undefined || status === 429 || status >= 500)
		return new EndpointError('claudeAway', message, Number(headers?.get('Retry-After')));
	return new EndpointError('answer', message, undefined, status === 400 ? 'refused' : 'failed');
}

/** Whether Anthropic takes the key, and lets it use the model. This costs nothing. Throws what is in the way. */
export async function tryClaude(key: string): Promise<void> {
	const { client, isApiError } = await clientFor(key);
	try {
		await client.models.retrieve(CLAUDE.model);
	} catch (error) {
		throw isApiError(error) ? problemOf(error) : error;
	}
}

export function claudeReader(
	{ key, onused }: Claude,
	{ sizeOf, smaller, upright }: Pictures,
): BlockReader {
	return {
		model: CLAUDE.model,
		isOurs: async () => false,
		async read(image, { maxSide, isRegion, asTable = false, signal, onWritten }) {
			const { client, isApiError } = await clientFor(key);
			const own = await sizeOf(image);
			if (!own) throw new EndpointError('answer', 'no picture');
			const limit = Math.min(maxSide || Infinity, sideForClaude(own));
			const isWhole = limit >= Math.max(own.width, own.height);
			const given = isWhole
				? { picture: await upright(image), size: own }
				: await smaller(image, limit, { quality: 0.92 });
			const size = { width: Math.round(given.size.width), height: Math.round(given.size.height) };
			const about: About = { isRegion, asTable, size };

			let written = '';
			let finish: Finish;
			try {
				const stream = client.beta.messages.stream(
					{
						model: CLAUDE.model,
						max_tokens: MOST_TOKENS,
						// Where its safeguards decline an old text by mistake, another model of Anthropic's goes on.
						betas: ['server-side-fallback-2026-07-01'],
						fallbacks: 'default',
						output_config: {
							effort: 'medium',
							format: { type: 'json_schema', schema: SCHEMA },
						},
						messages: [
							{
								role: 'user',
								content: [
									{
										type: 'image',
										source: {
											type: 'base64',
											media_type: mediaTypeOf(given.picture),
											data: await base64(given.picture),
										},
										transformations: { oversized_image: 'error' },
									},
									{ type: 'text', text: wordsFor(size, asTable) },
								],
							},
						],
					},
					{ signal },
				);
				let shown = 0;
				stream.on('text', (more) => {
					written += more;
					const now = performance.now();
					if (now - shown < TEXT_EVERY_MS) return;
					shown = now;
					onWritten(splitBlocks(written, about));
				});
				const { stop_reason: why, stop_details: details, usage } = await stream.finalMessage();
				onused?.({ input: usage.input_tokens, output: usage.output_tokens });
				if (why === 'refusal')
					throw new EndpointError(
						'answer',
						(details?.type === 'refusal' && details.explanation) ||
							'Claude declined to read this page',
						undefined,
						'failed',
					);
				if (why === 'schema_enforcement_failed')
					throw new EndpointError(
						'answer',
						'The answer had not the form it was asked for',
						undefined,
						'failed',
					);
				finish = why === 'end_turn' ? 'stop' : 'length';
			} catch (error) {
				if (signal.aborted) {
					// Stopped: what was written until then is kept.
					if (regionsIn(written).length === 0) throw signal.reason;
					finish = 'stopped';
				} else if (error instanceof EndpointError) throw error;
				else if (isApiError(error)) throw problemOf(error);
				else throw new EndpointError('answer', (error as Error).message, undefined, 'failed');
			}
			about.finish = finish;
			return {
				blocks: splitBlocks(written, about),
				finish,
				scaledTo: maxSide && limit === maxSide ? Math.max(size.width, size.height) : undefined,
			};
		},
	};
}

type MediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

function mediaTypeOf({ type }: Blob): MediaType {
	switch (type) {
		case 'image/png':
		case 'image/webp':
		case 'image/gif':
			return type;
		default:
			return 'image/jpeg';
	}
}
