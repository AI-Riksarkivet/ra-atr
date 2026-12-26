/** What the app shows, and how it comes to it: by what the chat had read, or by what a person has read here. */
import type { CallToolResult } from '@modelcontextprotocol/client';
import { readerIn, READING, readingSchema, type Reading } from '../src/wire.ts';
import type { Telling } from './telling.ts';

/** A picture that a person has handed in, no larger than what is sent. */
export interface Picture {
	name: string;
	/** A `data:` address. */
	address: string;
}

/** What is to be read. */
export interface Asked {
	source: string;
	scan?: number;
	side?: 'left' | 'right';
	/** What is searched for in it, and marked when it is shown. */
	find?: string[];
	/** Where the person has it, and nobody else. */
	picture?: Picture;
}

/** A scan that was read. */
export interface ReadScan {
	/** null: the chat has not said what it asked for. */
	asked: Asked | null;
	reading: Reading;
}

export type Shown =
	/** The chat has not said yet what this app was opened for. */
	| { is: 'waiting' }
	/** Nothing was asked for: a person can. */
	| { is: 'start' }
	/** `news`: what the server says meanwhile. */
	| { is: 'reading'; asked: Asked; news: string | null }
	| ({ is: 'page' } & ReadScan)
	/** `asked`: what can be tried again. `why`: null where the chat brought no answer. */
	| { is: 'failure'; asked: Asked | null; why: string | null };

export interface FileToSave {
	name: string;
	type: string;
	bytes: Uint8Array<ArrayBuffer>;
}

/** What the chat does for the app. */
export interface Tools {
	/** Has the server do something. Rejects where no answer comes. */
	call(
		name: string,
		args: Record<string, unknown>,
		signal: AbortSignal,
		onnews?: (message: string) => void,
	): Promise<CallToolResult>;
}

const textIn = ({ content }: CallToolResult): string =>
	content.flatMap((block) => (block.type === 'text' ? block.text : [])).join('\n\n');

/** The base64 of a `data:` address, and what kind of file it is. */
export function dataIn(address: string): { mimeType: string; data: string } {
	const comma = address.indexOf(',');
	const [mimeType = ''] = address.slice('data:'.length, comma).split(';');
	return { mimeType, data: address.slice(comma + 1) };
}

export class Session {
	#shown = $state.raw<Shown>({ is: 'waiting' });
	#last = $state.raw<ReadScan | null>(null);
	#tools: Tools;
	#telling: Pick<Telling, 'read'>;
	/** What was read here last: from then on the chat's own answer is not waited for any more. */
	#running: AbortController | null = null;
	/** The model is told a name of this reader: with every answer another. */
	onnamed?: (name: string) => void;

	constructor(tools: Tools, telling: Pick<Telling, 'read'>) {
		this.#tools = tools;
		this.#telling = telling;
	}

	get shown(): Shown {
		return this.#shown;
	}

	/** The scan that was read last. It stays open behind whatever is shown, until another one has been read. */
	get last(): ReadScan | null {
		return this.#last;
	}

	/** The chat has asked the server for something, and shows it here. */
	asked({ source, scan, side, find }: Partial<Asked>): void {
		if (this.#running) return;
		this.#shown = source
			? { is: 'reading', asked: { source, scan, side, find }, news: null }
			: { is: 'start' };
	}

	/** The server has answered the chat. */
	answered(result: CallToolResult): void {
		if (this.#running) return;
		const asked = this.#shown.is === 'reading' ? this.#shown.asked : null;
		this.#take(result, asked);
		// The chat has kept to itself what is for the app: it asks for that itself. The model has the text already.
		if (asked && this.#shown.is === 'start') void this.open(asked);
	}

	/** The chat waits no longer. */
	cancelled(): void {
		if (!this.#running) this.#shown = { is: 'start' };
	}

	/** Reads what the person asks for, and tells the model what it says. */
	async read(asked: Asked): Promise<void> {
		const text = await this.open(asked);
		if (text !== null) this.#telling.read(text);
	}

	/** Reads and shows it. Its text; null where it came to nothing, or the person has turned to something else. */
	async open(asked: Asked): Promise<string | null> {
		this.#running?.abort();
		const { signal } = (this.#running = new AbortController());
		this.#shown = { is: 'reading', asked, news: null };
		const { picture, source, scan, side, find } = asked;
		const [name, args] = picture
			? ['read_picture', { name: picture.name, ...dataIn(picture.address) }]
			: ['read_page', { source, scan, side, find }];
		let result: CallToolResult;
		try {
			result = await this.#tools.call(name, args, signal, (news) => {
				if (!signal.aborted) this.#shown = { is: 'reading', asked, news };
			});
		} catch (error) {
			if (signal.aborted) return null;
			console.error(error);
			this.#shown = { is: 'failure', asked, why: null };
			return null;
		}
		if (signal.aborted) return null;
		this.#take(result, asked);
		return result.isError ? null : textIn(result);
	}

	/** To where a person can ask for something else. */
	restart(): void {
		this.#leave({ is: 'start' });
	}

	/** Reads no further, and goes back to the scan that is open. */
	stop(): void {
		this.#leave(this.#last ? { is: 'page', ...this.#last } : { is: 'start' });
	}

	/** Nothing can come of what the person wants. */
	refuse(why: string): void {
		this.#leave({ is: 'failure', asked: null, why });
	}

	#leave(next: Shown): void {
		this.#running?.abort();
		this.#running = new AbortController();
		this.#shown = next;
	}

	#take(result: CallToolResult, asked: Asked | null): void {
		const name = readerIn(textIn(result));
		if (name) this.onnamed?.(name);
		const { data: reading } = readingSchema.safeParse(result._meta?.[READING]);
		if (result.isError) this.#shown = { is: 'failure', asked, why: textIn(result) || null };
		else if (reading) {
			this.#last = { asked, reading };
			this.#shown = { is: 'page', ...this.#last };
		} else this.#shown = { is: 'start' };
	}
}
