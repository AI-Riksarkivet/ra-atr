/** Asking a server that a person has connected, whichever kind it is: its address, its key, and what can go wrong. */
import { toBase64 } from '@ra-atr/document';
import { barTo, besides, type Bar } from './own-network.ts';
import type { Followed, Silence } from './silence.ts';

/** Why a server cannot be used, for the interface to say in words. */
export type EndpointProblem =
	/** Not an address. */
	| 'address'
	/** The browser lets nothing through to it. */
	| Bar
	/** No answer: the server is off, or the network is another. Or it is as with `closed`, and the browser hides it. */
	| 'unreachable'
	/** Something answers, and the browser does not let this site see what: it allows no other sites, or wants a key. */
	| 'closed'
	/** It wants a key, or another one. */
	| 'key'
	/** It cannot answer now: it is starting or has too much to do, or a proxy answers for one that is gone. */
	| 'busy'
	/** Anthropic does not take the key: it is wrong or withdrawn, may not use the model, or has no credit left. */
	| 'claudeKey'
	/** Anthropic does not answer, or not now. */
	| 'claudeAway'
	/** It answers, but not as the API does, or serves no model, or has something against what it was asked for. */
	| 'answer';

export class EndpointError extends Error {
	constructor(
		readonly problem: EndpointProblem,
		detail = '',
		/** Seconds until a busy server wants to be asked again; 0 or NaN: it does not say; unset: it is not busy. */
		readonly retryAfter?: number,
		/**
		 * Set where the detail is what the server itself has against what it was asked for: it does not take that as it was
		 * asked, or failed over it. It may well answer the next question.
		 */
		readonly said?: 'refused' | 'failed',
	) {
		super(detail || problem);
		this.name = 'EndpointError';
	}
}

/** What an address can end with that belongs to the API: the examples for a server often give the whole of it. */
const OF_THE_API = /\/v1(?:\/(?:chat\/completions|completions|models))?$/;

/**
 * The API's root for the address a person typed: `localhost:8000`, `https://host/v1/chat/completions` and `/gpu`, a path
 * behind this app's own address, are all taken.
 */
export function apiRoot(address: string, own = globalThis.location?.origin): string {
	const typed = address.trim();
	let url: URL;
	try {
		if (typed === '') throw new TypeError('no address');
		if (typed.startsWith('/')) url = new URL(typed, own);
		else url = new URL(/^https?:\/\//i.test(typed) ? typed : `http://${typed}`);
	} catch {
		throw new EndpointError('address', typed);
	}
	return `${url.origin}${url.pathname.replace(/\/+$/, '').replace(OF_THE_API, '')}/v1`;
}

/** How often a server that is busy is asked, and how long it is given when it does not say. */
const BUSY_TRIES = 6;
const BUSY_SECONDS = 2;

const sleep = (seconds: number, signal: AbortSignal): Promise<void> =>
	new Promise((resolve, reject) => {
		// One that is aborted already says so to nobody any more.
		signal.throwIfAborted();
		const timer = setTimeout(resolve, seconds * 1000);
		signal.addEventListener('abort', () => {
			clearTimeout(timer);
			reject(signal.reason);
		});
	});

interface Ask {
	key?: string | undefined;
	headers?: Readonly<Record<string, string>> | undefined;
	signal: AbortSignal;
	/** The server's, for all that is asked of it. */
	silence: Silence;
	/** Called when the server is too busy for it (true), and when it need not be asked again any more (false). */
	onbusy?: ((isBusy: boolean) => void) | undefined;
}

/**
 * Ask a model, again when the server is busy for the moment. What it answers comes as it is written, part by part, from
 * a server that streams, and as the only part from one that does not.
 */
export async function* askModel(
	url: string,
	body: object,
	{ key, headers, signal, silence, onbusy }: Ask,
): AsyncGenerator<unknown> {
	const init = {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...headers },
		body: JSON.stringify(body),
	};
	let isRefused = false;
	const refuse = (now: boolean) => {
		if (now !== isRefused) onbusy?.((isRefused = now));
	};
	try {
		for (let attempt = 1; ; attempt++) {
			const followed = silence.follow(signal);
			let wait: number | undefined;
			try {
				const res = await send(url, key, { ...init, signal: followed.signal });
				refuse(false);
				return yield* partsOf(res, followed);
			} catch (error) {
				wait = error instanceof EndpointError ? error.retryAfter : undefined;
				if (wait !== undefined) refuse(true);
				if (wait === undefined || attempt === BUSY_TRIES) throw error;
			} finally {
				followed.end();
			}
			await sleep(Math.min(60, wait || BUSY_SECONDS), signal);
		}
	} finally {
		refuse(false);
	}
}

/**
 * The parts of an answer: the data of its server-sent events, or the whole of it. A stream whose connection breaks off
 * ends with that, as one does that is done: WebKit on Linux does not tell the two apart. Nothing in it has said then why
 * it ended.
 */
async function* partsOf(res: Response, { signal, heard }: Followed): AsyncGenerator<unknown> {
	heard();
	if (!res.body || !res.headers.get('Content-Type')?.startsWith('text/event-stream'))
		return yield await jsonOf(res, signal);
	const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
	let hasBegun = false;
	try {
		let rest = '';
		for (;;) {
			const { done, value } = await reader.read();
			heard();
			const lines = (rest + (value ?? '')).split('\n');
			rest = done ? '' : lines.pop()!;
			for (const line of lines) {
				const data = line.startsWith('data:') ? line.slice(5).trim() : '';
				if (data === '[DONE]') return;
				if (!data) continue;
				yield JSON.parse(data);
				hasBegun = true;
			}
			if (done) return;
		}
	} catch (error) {
		signal.throwIfAborted();
		if (error instanceof SyntaxError) throw new EndpointError('answer', res.url);
		if (!hasBegun) throw new EndpointError('unreachable', res.url);
	} finally {
		void reader.cancel().catch(() => {});
	}
}

async function jsonOf(res: Response, signal?: AbortSignal | null): Promise<unknown> {
	try {
		return await res.json();
	} catch (error) {
		// Stopped or cut off in the middle of the answer, or no answer of the kind.
		signal?.throwIfAborted();
		throw new EndpointError(error instanceof SyntaxError ? 'answer' : 'unreachable', res.url);
	}
}

/** What a server says is wrong: in a problem's `detail` (RFC 9457), in OpenAI's `message`, or as it comes. */
async function detailOf(res: Response): Promise<string> {
	const text = await res.text();
	try {
		const { detail, message, error } = JSON.parse(text);
		const said = detail ?? message ?? error?.message ?? error;
		if (typeof said === 'string' && said) return `${said} (${res.status})`;
	} catch {
		// Not JSON.
	}
	return `${res.status} ${text.slice(0, 300)}`.trim();
}

/** Ask once, for an answer in JSON. */
export const ask = async (url: string, key: string | undefined, init: RequestInit = {}) =>
	jsonOf(await send(url, key, init), init.signal);

/** Knock at a server that says nothing: it is asked for its models, which every one can name at once. */
export const knock =
	(root: string, key: string | undefined) =>
	(signal: AbortSignal): Promise<unknown> =>
		ask(`${root}/models`, key, { signal, cache: 'no-store' });

/** `fetch`, from a server that a person has connected: what is in the way is an `EndpointError`. */
export async function reach(url: string, init: RequestInit = {}): Promise<Response> {
	try {
		return await fetch(url, { ...init, ...besides(url) });
	} catch (error) {
		const { name } = error as Error;
		// The server is known to be gone already, whatever the browser calls it.
		if (init.signal?.reason instanceof EndpointError) throw init.signal.reason;
		if (name === 'AbortError') throw error;
		const isThere = async () => name !== 'TimeoutError' && (await answers(url));
		throw new EndpointError(
			(await barTo(url)) ?? ((await isThere()) ? 'closed' : 'unreachable'),
			url,
		);
	}
}

async function send(url: string, key: string | undefined, init: RequestInit): Promise<Response> {
	const headers = { ...init.headers, ...(key ? { Authorization: `Bearer ${key}` } : {}) };
	const res = await reach(url, { ...init, headers });
	if (res.status === 401 || res.status === 403) throw new EndpointError('key', `${res.status}`);
	if (!res.ok) {
		const { status } = res;
		const isBusy = status === 429 || status === 503;
		const seconds = isBusy ? Number(res.headers.get('Retry-After')) : undefined;
		const said = status === 400 || status === 422 ? 'refused' : 'failed';
		const problem = isBusy || status === 502 || status === 504 ? 'busy' : 'answer';
		throw new EndpointError(problem, await detailOf(res), seconds, said);
	}
	return res;
}

/**
 * Whether anything answers there. It is all that a page may know of a server that does not allow it to ask, and of one
 * that misses a key and says so without the headers for other sites, as vLLM does. On a page that is served with
 * `Cross-Origin-Embedder-Policy: require-corp` the browser does not tell this either.
 */
const answers = (url: string): Promise<boolean> =>
	fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(3000), ...besides(url) }).then(
		() => true,
		() => false,
	);

/** A picture as such servers take it: inside the JSON of the ask. */
export const base64 = async (picture: Blob): Promise<string> =>
	toBase64(new Uint8Array(await picture.arrayBuffer()));
