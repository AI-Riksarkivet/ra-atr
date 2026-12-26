import { EndpointError } from './asking.ts';

/** How long a server may say nothing before it is asked whether it is there. */
const SILENCE = 60_000;
/** How long it has for an answer to that. */
const PATIENCE = 14 * 60_000;

/** One ask, while it is followed. */
export interface Followed {
	/** Ends the ask when it is stopped, and when the server is gone: the reason is the error then. */
	signal: AbortSignal;
	/** Something has come from the server. */
	heard(): void;
	/** The ask is over. */
	end(): void;
}

/**
 * Tells a server that is gone from one that is only silent.
 *
 * It may say nothing for minutes and be well: a page takes its time, and those of others may come first. And it may be
 * gone without a word: a tunnel to it holds the connection, and so does a machine that hangs. So it is asked something
 * small after a while, and any answer will do. A simple server answers nothing else while it works on a page. That is
 * why it has long for it, and why whatever it says to another ask counts as well.
 */
export class Silence {
	readonly #question: (signal: AbortSignal) => Promise<unknown>;
	/** What is asked of it now: how to end each. */
	readonly #open = new Set<AbortController>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#asking: AbortController | undefined;

	/** `question` asks it for something small. */
	constructor(question: (signal: AbortSignal) => Promise<unknown>) {
		this.#question = question;
	}

	/** Follow an ask that begins. */
	follow(stop?: AbortSignal): Followed {
		const gone = new AbortController();
		if (this.#open.size === 0) this.#listen();
		this.#open.add(gone);
		return {
			signal: stop ? AbortSignal.any([stop, gone.signal]) : gone.signal,
			heard: () => this.#listen(),
			end: () => {
				this.#open.delete(gone);
				if (this.#open.size === 0) this.#rest();
			},
		};
	}

	#listen(): void {
		this.#rest();
		this.#timer = setTimeout(() => void this.#ask(), SILENCE);
	}

	async #ask(): Promise<void> {
		const asking = (this.#asking = new AbortController());
		this.#timer = setTimeout(() => this.#giveUp(), PATIENCE);
		const isGone = await this.#question(asking.signal).then(
			() => false,
			({ problem }: Partial<EndpointError>) => problem === 'unreachable',
		);
		// It was heard of meanwhile, or nothing is asked of it any more.
		if (asking.signal.aborted) return;
		if (isGone) this.#giveUp();
		else this.#listen();
	}

	#giveUp(): void {
		this.#rest();
		for (const gone of this.#open) gone.abort(new EndpointError('unreachable', 'silent'));
	}

	#rest(): void {
		clearTimeout(this.#timer);
		this.#asking?.abort();
	}
}
