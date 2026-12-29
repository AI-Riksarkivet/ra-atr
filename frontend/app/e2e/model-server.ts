import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** What the app has asked: with which words, and the picture that it showed, as the address of its data. */
interface Asked {
	words: string;
	picture: string;
}

/** What a general model says of a page: Markdown, with no places. */
const LETTER = `# A letter

Stockholm den 3 Martij 1712

Min käre Broder,
Jag hafwer bekommit Titt bref
och tackar derföre.

Eder tienare
Oluf Pehrsson`;

const json = (res: ServerResponse, status: number, body: unknown) =>
	res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Part {
	text?: string;
	image_url?: { url: string };
}

/** What is used here of a request to OpenAI's API. */
interface Wish {
	stream?: boolean;
	max_tokens?: number;
	messages: { content: string | Part[] }[];
}

/**
 * Stands in for a server with a model that reads pictures, over OpenAI's API as vLLM has it. Every picture gets the same
 * answer, and what was asked is kept.
 */
export class ModelServer {
	/** The name that the model is offered under. */
	model = 'Qwen/Qwen3.5-9B';
	answer = LETTER;
	/** The milliseconds before each piece of the answer. */
	pause = 0;
	/** The status that it answers a picture with, where that is not to be read. */
	refuses: number | null = null;
	/** Whether the answer stops in the middle, and the connection with it. */
	breaksOff = false;
	readonly asked: Asked[] = [];

	readonly #server = createServer((req, res) => {
		res.setHeader('access-control-allow-origin', this.app);
		res.setHeader('access-control-allow-headers', '*');
		void this.#serve(req, res);
	});

	/** `app`: the address of the app, whose pages alone may ask it. */
	constructor(readonly app: string) {}

	async start(): Promise<this> {
		await new Promise<void>((resolve) => this.#server.listen(0, '127.0.0.1', resolve));
		return this;
	}

	async stop(): Promise<void> {
		this.#server.closeAllConnections();
		await new Promise((resolve) => this.#server.close(resolve));
	}

	get address(): string {
		return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
	}

	async #serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
		if (req.method === 'OPTIONS') return void res.writeHead(204).end();
		if (req.url === '/v1/models') {
			return void json(res, 200, { object: 'list', data: [{ id: this.model, object: 'model' }] });
		}
		if (req.url !== '/v1/chat/completions') return void json(res, 404, {});
		// After a connection has broken the app looks whether anybody is there.
		if (req.method !== 'POST') return void json(res, 405, {});

		let body = '';
		for await (const piece of req) body += piece;
		const wish = JSON.parse(body) as Wish;
		// Before the first page the app shows a small white picture, to hear in which form the model answers.
		const isTrial = (wish.max_tokens ?? Infinity) <= 8;
		const said = isTrial ? this.answer.slice(0, 7) : this.answer;
		if (!isTrial) {
			const parts = wish.messages.flatMap(({ content }): Part[] =>
				typeof content === 'string' ? [{ text: content }] : content,
			);
			this.asked.push({
				words: parts.map(({ text }) => text ?? '').join(''),
				picture: parts.find((part) => part.image_url)?.image_url?.url ?? '',
			});
			if (this.refuses) return void json(res, this.refuses, { error: { message: 'No' } });
		}
		if (!wish.stream) {
			return void json(res, 200, {
				choices: [{ index: 0, message: { content: said }, finish_reason: 'length' }],
			});
		}

		res.writeHead(200, { 'content-type': 'text/event-stream' });
		const send = (choice: object) =>
			res.write(`data: ${JSON.stringify({ choices: [{ index: 0, ...choice }] })}\n\n`);
		const pieces = said.match(/[^]{1,12}/g) ?? [];
		for (const [i, content] of pieces.entries()) {
			if (!isTrial && this.breaksOff && i > pieces.length / 2) return void res.destroy();
			if (!isTrial && this.pause) await wait(this.pause);
			send({ delta: { content } });
		}
		send({ delta: {}, finish_reason: 'stop' });
		res.end('data: [DONE]\n\n');
	}
}
