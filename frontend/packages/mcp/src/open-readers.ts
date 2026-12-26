/**
 * The readers that are open in chats, so that a model can have something shown in one. No chat passes a server's message
 * on to an app: an open reader asks, on and on, what it is to show, and says with its next question what came of the last
 * order. This is all that the server keeps between two requests.
 */
import { Refusal } from './refusal.ts';
import type { Order, Shown, Wanted } from './wire.ts';

/** So long a question stays open. Whatever is between the two would end one that takes much longer. */
const ASKED_FOR_MS = 25_000;
/** A reader that is only being opened, or is between two questions, has so long to take an order. */
const TAKEN_WITHIN_MS = 10_000;
/** And so long to say what came of it; for some, a scan has to be read first. */
const SHOWN_WITHIN_MS = 20_000;
const READ_WITHIN_MS = 5 * 60_000;
/** One that has not asked for so long is closed. */
const GONE_AFTER_MS = 60_000;
/** So many names are kept in mind: whoever asks can be anybody. */
const MOST_NAMES = 2000;

const NOBODY =
	'No reader of that name answers. It may have been closed, or have been out of sight for a long time: if the user scrolls to it, it answers again. read_page opens a new one.';
const SILENT = 'The reader took this and has not said since that it was shown.';

interface OpenReader {
	/** When it last asked, or was asked for. */
	heard: number;
	/** What it is to show, in this order. The first stays until it was answered: an answer can be lost on its way. */
	orders: Given[];
	/** Answers the question that it asks now; null while it asks none. */
	answer: ((answer: Answer) => void) | null;
}

interface Given extends Order {
	/** The reader has it. */
	taken(): void;
	shown(said: Shown): void;
}

/** An order; null where nothing has come up; 'over' for one that is to ask no more. */
export type Answer = Order | 'over' | null;

export class OpenReaders {
	#byName = new Map<string, OpenReader>();
	#last = 0;

	/** How many names are known now. */
	get count(): number {
		return this.#byName.size;
	}

	/** A name for a reader that is about to be opened. */
	name(): string {
		return Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString('hex');
	}

	/** What the reader that goes by all these names is to show next. `shown`: what came of the order before. */
	async ask(
		names: readonly string[],
		shown: Shown | undefined,
		signal: AbortSignal,
	): Promise<Answer> {
		const reader = this.#readerOf(names);
		if (!reader) return 'over';
		const { orders } = reader;
		if (shown && orders[0]?.id === shown.id) orders.shift()!.shown(shown);
		// The same reader in another place, or its question before this one.
		reader.answer?.('over');
		if (signal.aborted) return null;
		const { promise, resolve } = Promise.withResolvers<Answer>();
		reader.answer = resolve;
		this.#handTo(reader);
		const nothing = () => resolve(null);
		const timer = setTimeout(nothing, ASKED_FOR_MS);
		signal.addEventListener('abort', nothing, { once: true });
		const answer = await promise;
		clearTimeout(timer);
		signal.removeEventListener('abort', nothing);
		if (reader.answer === resolve) reader.answer = null;
		return answer;
	}

	/** Has something shown in the reader, and gives what it says of that. */
	async show(name: string, wanted: Wanted, signal: AbortSignal): Promise<Shown> {
		const reader = this.#readerOf([name]);
		if (!reader) throw new Refusal(NOBODY);
		const { promise, resolve, reject } = Promise.withResolvers<Shown>();
		const refuse = (why: string) => reject(new Refusal(why));
		const mayRead = wanted.scan !== undefined || wanted.side !== undefined;
		let timer = setTimeout(refuse, TAKEN_WITHIN_MS, NOBODY);
		const order: Given = {
			id: ++this.#last,
			wanted,
			taken() {
				clearTimeout(timer);
				timer = setTimeout(refuse, mayRead ? READ_WITHIN_MS : SHOWN_WITHIN_MS, SILENT);
			},
			shown: resolve,
		};
		const stop = () => reject(signal.reason);
		signal.addEventListener('abort', stop, { once: true });
		reader.orders.push(order);
		this.#handTo(reader);
		try {
			return await promise;
		} finally {
			clearTimeout(timer);
			signal.removeEventListener('abort', stop);
			const at = reader.orders.indexOf(order);
			if (at >= 0) reader.orders.splice(at, 1);
		}
	}

	#handTo({ orders: [order], answer }: OpenReader): void {
		if (!order || !answer) return;
		order.taken();
		const { id, wanted } = order;
		answer({ id, wanted });
	}

	/** The reader that goes by one of the names, which goes by all of them from now on; null where there are too many. */
	#readerOf(names: readonly string[]): OpenReader | null {
		const now = Date.now();
		// One that has an order may be reading a scan for it, and asks again when that is done.
		for (const [name, { heard, orders }] of this.#byName)
			if (orders.length === 0 && now - heard > GONE_AFTER_MS) this.#byName.delete(name);
		const [known, ...others] = new Set(names.flatMap((name) => this.#byName.get(name) ?? []));
		if (!known && this.#byName.size >= MOST_NAMES) return null;
		const reader = known ?? { heard: now, orders: [], answer: null };
		reader.heard = now;
		for (const other of others) {
			// It was told of by a name that it had not given yet.
			reader.orders.push(...other.orders.splice(0));
			other.answer?.('over');
		}
		for (const name of names) this.#byName.set(name, reader);
		return reader;
	}
}
