/**
 * A server that reads pages, over HTTP. Two kinds are known, and each is asked in its own words:
 *
 * - `openai`: a model that writes down what stands on a picture, behind OpenAI's API, as vLLM serves it (below).
 * - `protocol`: any other model, a line detector with a line reader behind it for one (`model-protocol.ts`).
 *
 * Both list their models at `/v1/models`, each in its own shape, which is how they are told apart.
 */
import type { Looked } from '@ra-atr/document';
import { type About, type Block, type Finish, splitBlocks } from './answer.ts';
import {
	apiRoot,
	ask,
	askModel,
	base64,
	EndpointError,
	knock,
	type EndpointProblem,
} from './asking.ts';
import { answerOf, isDialect } from './dialect.ts';
import { hasRunAwayOnPage } from './loops.ts';
import { isOurs, type Manner, mannerOf, type Named, OURS, type OwnPrompt } from './manners.ts';
import { servedModels, type ServedModel } from './model-protocol.ts';
import { titleOf } from './page-readers.ts';
import type { Pictures } from './pictures.ts';
import { askForLooks, looksIn } from './served-looks.ts';
import { Silence } from './silence.ts';
import { readerWords, spansIn, type ReaderWord } from './words.ts';

/** Something that reads a picture and gives the blocks of text on it. */
export interface BlockReader {
	/** The name of the model, for the record of a read. */
	readonly model: string;
	/** It runs in this browser. */
	readonly isHere?: boolean;
	/**
	 * What a person has it asked, for the record of a read; undefined where it is asked as usual. Tables are asked for in
	 * words of their own. What a server has under a name that tells nothing is known once it has read.
	 */
	ownPrompt?(): OwnPrompt | undefined;
	/** Whether it is a page reader of this project, which knows whole pages only. Unset: it is none. */
	isOurs?(signal: AbortSignal): Promise<boolean>;
	read(
		image: Blob,
		options: {
			/** Scale the picture down to this longer side first; unset or 0: as the model takes it. */
			maxSide?: number;
			/** The picture is a region of a page. Of a model that does not say where it reads, all is there. */
			isRegion?: boolean;
			/** The picture shows one table: have it written as one. */
			asTable?: boolean;
			/** Which page of an opening it is. */
			side?: 'left' | 'right' | undefined;
			signal: AbortSignal;
			/** Called with what is written so far, where the reader gives it while it writes. */
			onWritten: (blocks: Block[]) => void;
			/** Called with where it has looked on the picture since the last time, where the reader says it. */
			onLooked?: (looked: Looked) => void;
		},
	): Promise<BlockAnswer>;
}

export interface BlockAnswer {
	blocks: Block[];
	/** Why it ended: the model was done, it had no more room or ran away, or somebody stopped it. */
	finish: Finish;
	/** Unset where the reader does not say how sure it was. */
	words?: ReaderWord[];
	/** The longer side that the picture was scaled down to for want of room or speed; unset: it was read as usual. */
	scaledTo?: number;
	/** The same with so many words more: a part of the page had been passed over, and was read after it. */
	fuller?: { blocks: Block[]; words: ReaderWord[]; gained: number };
}

/** A model on a server. */
export interface EndpointReader extends BlockReader {
	/** Where its name does not say so, the server is asked, unless a page has been read by then. */
	isOurs(signal: AbortSignal): Promise<boolean>;
}

export interface Endpoint extends Named {
	/** The server's address, with or without `/v1`. */
	url: string;
	/** Sent as a bearer token. */
	key?: string | undefined;
	/** What a person wants the model to be asked; unset: the usual (`wordsFor`). */
	prompt?: OwnPrompt | undefined;
	/** Called for each question that the server is too busy for (true), and when that is over (false). */
	onbusy?: ((isBusy: boolean) => void) | undefined;
}

/** What a server offers. */
export interface Served {
	kind: 'openai' | 'protocol';
	models: readonly ServedModel[];
}

/** A model in the list of a server with OpenAI's API. */
interface Listed {
	id?: unknown;
	/** vLLM: the repository or the folder that it is from. */
	root?: unknown;
	/** llama.cpp: what it can be given. */
	architecture?: { input_modalities?: unknown };
}

const mayTakePictures = ({ architecture }: Listed): boolean => {
	const taken = architecture?.input_modalities;
	return !Array.isArray(taken) || taken.includes('image');
};

/** What is served at the address a person typed. */
export async function servedAt(address: string, key?: string): Promise<Served> {
	const answer = (await ask(`${apiRoot(address)}/models`, key, {
		signal: AbortSignal.timeout(8000),
	}).catch((error: Error) => {
		throw error.name === 'TimeoutError' ? new EndpointError('unreachable', address) : error;
	})) as { data?: Listed[] } | null;
	const spoken = servedModels(answer);
	const listed = Array.isArray(answer?.data) ? answer.data : [];
	// Of a server that has none, one is asked all the same: it says best itself what is missing.
	const able = listed.filter(mayTakePictures);
	const models =
		spoken ??
		(able.length > 0 ? able : listed).flatMap(({ id, root }) =>
			typeof id === 'string'
				? {
						name: id,
						title: titleOf(id),
						takesBox: false,
						...(typeof root === 'string' && { root }),
					}
				: [],
		);
	if (models.length === 0) throw new EndpointError('answer', 'no model');
	return { kind: spoken ? 'protocol' : 'openai', models };
}

/*
 * A model behind OpenAI's API. One request reads one picture, whole: such models were trained on whole pages. The answer
 * is shown while it is written, but for a server that says where its model looked for each word: it can say so of a whole
 * answer only, and the words' places are worth the second that the text comes later. The server cleans no streamed answer
 * of what the model wrote twice; `splitBlocks` does, as for the model in the browser.
 *
 * `serving/README.md` on the repository of this project's page reader says how to start a server for it, and with which
 * draft model it is fastest.
 */

/** The text is given on this often at most: it need not come faster than it can be read. */
const TEXT_EVERY_MS = 60;

/** What is wrong with a server that is there no more. A proxy in front of it may still answer. */
const GONE: ReadonlySet<EndpointProblem> = new Set(['unreachable', 'closed', 'busy']);

/** How a server that refuses a request speaks of what it was asked for besides. One that does not say it means all. */
const REFUSED: Readonly<Record<string, RegExp>> = {
	logprobs: /logprob/i,
	max_tokens: /max_(?:\w+_)?tokens|context|too (?:long|large)/i,
	temperature: /temperature/i,
	chat_template_kwargs: /chat_template_kwargs/i,
	reasoning_effort: /reasoning|thinking/i,
	response_format: /response_format|schema|grammar|structured|guided/i,
};

/** What servers say of an answer that ended before the model was done: it had no more room, or was broken off. */
const NOT_DONE: ReadonlySet<string> = new Set([
	'length',
	'abort',
	'error',
	'repetition',
	'content_filter',
]);

/** A small white picture, to find out what a server gives with an answer. */
const NOTHING =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAQAAAACCEkxzAAAAEklEQVR42mP4DwUMo4xRBukMAOPT/hAC2mzjAAAAAElFTkSuQmCC';
const NOTHING_SIZE = { width: 64, height: 64 };

/** A part of a streamed answer (`delta`), or a whole one (`message`). */
interface Part {
	choices?: {
		delta?: { content?: string | null };
		message?: { content?: string | null };
		/** Of each token of this part: vLLM's are the model's own probabilities, before the server's rules. */
		logprobs?: { content?: { token: string; logprob: number }[] | null } | null;
		/** Where the model looked (`served-looks.ts`). */
		routed_experts?: string | null;
		finish_reason?: string | null;
	}[];
	/** What went wrong after the answer had begun. */
	error?: { message?: string } | string;
}

/** What is known of a server's model once it has answered. */
interface Learnt {
	/** It is a page reader of this project. */
	isOurs: boolean;
	/** The server says where it looked. */
	givesLooks: boolean;
}

export function endpointReader(
	{ url, key, prompt, onbusy, ...named }: Endpoint,
	{ sizeOf, smaller, upright }: Pictures,
): EndpointReader {
	const root = apiRoot(url);
	const address = `${root}/chat/completions`;
	const silence = new Silence(knock(root, key));
	const model = named.name;
	const other = mannerOf(named, prompt);
	/** What the server has refused to give besides an answer. */
	let without: ReadonlySet<string> = new Set();
	const byName = isOurs(named);
	let learnt: Learnt | undefined =
		byName === false ? { isOurs: false, givesLooks: false } : undefined;
	/** The question for it, while it is asked. */
	let learning: Promise<void> | undefined;

	/** Ask, once more without what a server refuses of `besides`. */
	async function* askFor(
		body: object,
		besides: Manner['besides'],
		signal: AbortSignal,
		headers?: Record<string, string>,
	): AsyncGenerator<Part> {
		const how = { key, headers, signal, silence, onbusy };
		let refused = without;
		for (;;) {
			const taken = Object.entries(besides).filter(([name]) => !refused.has(name));
			const asked = { model, ...body, ...Object.fromEntries(taken) };
			try {
				yield* askModel(address, asked, how) as AsyncGenerator<Part>;
				// It was that which it refused, and it need not be sent every picture twice.
				without = refused;
				return;
			} catch (error) {
				const isRefused = error instanceof EndpointError && error.said === 'refused';
				if (!isRefused || taken.length === 0) throw error;
				const names = taken.map(([name]) => name);
				const spokenOf = names.filter((name) => REFUSED[name]?.test(error.message));
				refused = new Set([...refused, ...(spokenOf.length > 0 ? spokenOf : names)]);
			}
		}
	}

	/**
	 * An answer has ended without a word on why. The server may be gone: a browser need not tell a stream that was cut off
	 * from a whole one, and WebKit on Linux does not. This fails where it is.
	 */
	async function makeSureItIsThere(signal: AbortSignal): Promise<void> {
		try {
			await knock(root, key)(AbortSignal.any([signal, AbortSignal.timeout(8000)]));
		} catch (error) {
			signal.throwIfAborted();
			if (GONE.has((error as EndpointError).problem)) throw error;
		}
	}

	/** Find out what it is. Of pages that begin together the first one asks, for all of them. */
	async function learn(signal: AbortSignal): Promise<void> {
		try {
			await (learning ??= askNothing(signal).finally(() => (learning = undefined)));
		} catch (error) {
			// The page that asked was stopped, and this one was not.
			if ((error as Error).name === 'AbortError' && !signal.aborted) return learn(signal);
			throw error;
		}
	}

	/**
	 * Ask in the words of this project's page readers for one token about a picture of nothing. Only they begin to answer
	 * with a corner, whatever the server calls them, and it shows whether the server says where they look.
	 */
	async function askNothing(signal: AbortSignal): Promise<void> {
		const { body, headers } = askForLooks();
		const asked = { model, ...OURS.ask(NOTHING, false), ...OURS.besides, ...body, max_tokens: 1 };
		try {
			const how = { key, headers, signal, silence, onbusy };
			for await (const part of askModel(address, asked, how) as AsyncGenerator<Part>) {
				const choice = part?.choices?.[0];
				learnt = {
					isOurs: byName ?? isDialect(choice?.message?.content ?? ''),
					givesLooks: !!looksIn(choice?.routed_experts, 1, NOTHING_SIZE, NOTHING_SIZE),
				};
			}
		} catch (error) {
			signal.throwIfAborted();
			// A server that is too busy for this is too busy for a page.
			if (error instanceof EndpointError && error.retryAfter !== undefined) throw error;
			// Else it is gone, or takes pages but not this question: the page will tell.
		}
	}

	return {
		model,
		ownPrompt: () => ((byName ?? learnt?.isOurs) ? OURS : other).own,
		async isOurs(signal) {
			if (byName === undefined && !learnt) await learn(signal);
			return byName ?? learnt?.isOurs ?? false;
		},
		async read(image, { maxSide, isRegion, asTable = false, signal, onWritten }) {
			if (!learnt) await learn(signal);
			const known = learnt ?? { isOurs: byName ?? false, givesLooks: false };
			const manner = known.isOurs ? OURS : other;
			const looking = known.givesLooks ? askForLooks() : undefined;

			const limit = Math.min(maxSide || Infinity, manner.side ?? Infinity);
			const own = manner.side ? await sizeOf(image) : null;
			const fits = limit === Infinity || (own && Math.max(own.width, own.height) <= limit);
			const scaled = fits ? null : await smaller(image, limit, { quality: 0.92 });
			const picture = scaled?.picture ?? (await upright(image));
			const data = `data:${picture.type || 'image/jpeg'};base64,${await base64(picture)}`;
			const body = { stream: true, ...manner.ask(data, asTable), ...looking?.body };
			const about: About = { isRegion, asTable, size: scaled?.size ?? own ?? undefined };

			let written: string | undefined;
			/** All of the answer. A server that does not go on from what it was given of it begins at a corner. */
			const answer = (): string => {
				const said = answerOf(written ?? '');
				return asTable && !said.startsWith('<x_') ? (manner.tableBegun ?? '') + said : said;
			};
			let finish: Finish | undefined;
			let isStreamed = false;
			const tokens: { token: string; logprob: number }[] = [];
			let where: string | null | undefined;
			let shown = 0;
			try {
				for await (const part of askFor(body, manner.besides, signal, looking?.headers)) {
					if (part?.error)
						throw new EndpointError(
							'answer',
							typeof part.error === 'string' ? part.error : part.error.message,
							undefined,
							'failed',
						);
					// The last part of a stream may only count the tokens.
					const [choice] = part?.choices ?? [];
					if (!choice) continue;
					const more = choice.delta ?? choice.message;
					if (typeof more?.content === 'string') written = (written ?? '') + more.content;
					tokens.push(...(choice.logprobs?.content ?? []));
					where = choice.routed_experts ?? where;
					isStreamed ||= !!choice.delta;
					const why = choice.finish_reason;
					if (why) finish = NOT_DONE.has(why) ? 'length' : 'stop';
					const now = performance.now();
					if (!written || now - shown < TEXT_EVERY_MS) continue;
					shown = now;
					onWritten(splitBlocks(answer(), about));
					if (hasRunAwayOnPage(written)) {
						// Its connection is closed with this, and the server stops too.
						finish = 'length';
						break;
					}
				}
				if (!finish && (isStreamed || written === undefined)) await makeSureItIsThere(signal);
			} catch (error) {
				// Stopped: what was written until then is kept.
				if (!signal.aborted || !written) throw error;
				finish = 'stopped';
			}
			if (written === undefined) {
				if (!finish) throw new EndpointError('answer', 'no text');
				// It ended of its own accord, and had nothing to write, or no room for it after a long thought.
				written = '';
			}
			learnt ??= known;
			// Only of a stream is it unknown whether it was whole when nothing says why it ended.
			about.finish = finish ??= isStreamed ? 'length' : 'stop';

			const raw = answer();
			const begun = raw.slice(0, raw.length - answerOf(written).length);
			const texts = tokens.map(({ token }) => answerOf(token));
			const spans = spansIn(raw, [begun, ...texts])?.slice(1);
			const logProbs = tokens.map(({ logprob }) => logprob);
			const given = where ? (scaled?.full ?? (await sizeOf(picture))) : null;
			const looks = given ? looksIn(where, tokens.length, given, scaled?.size ?? given) : undefined;
			const isSmaller = scaled && maxSide && maxSide < (manner.side ?? Infinity);
			return {
				blocks: splitBlocks(raw, about),
				finish,
				words: spans && readerWords(raw, { text: raw, spans, logProbs, looks }, about),
				scaledTo: isSmaller ? Math.max(scaled.size.width, scaled.size.height) : undefined,
			};
		},
	};
}
