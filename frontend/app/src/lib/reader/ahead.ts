/** ra-atr: the page that is read next, made ready for the model in a worker of its own while this one is read. */
import { overhear } from '#lib/log/note.ts';
import type { PrepareAnswer, PrepareAsk } from '../../worker-prepare';
import type { Prepared } from './prepare';

type Coming = Promise<Prepared | undefined>;

/** Not more than these, since a page takes some thirty megabytes: one whose turn comes, and the one after it. */
const HELD = 2;

export class Ahead {
	#worker: Worker | undefined;
	#asked = 0;
	/** What is told of each that was asked for, when it is ready or went wrong. */
	readonly #tell = new Map<number, (prepared?: Prepared) => void>();
	/** Those that were begun last, and that nobody has taken. */
	#held: readonly { image: Blob; maxSide: number; prepared: Coming }[] = [];

	/** Make this picture ready, scaled down to `maxSide`; 0: as it is. */
	begin(image: Blob, maxSide = 0): void {
		if (this.#heldOf(image, maxSide)) return;
		const id = ++this.#asked;
		const { promise: prepared, resolve } = Promise.withResolvers<Prepared | undefined>();
		this.#tell.set(id, resolve);
		this.#held = [...this.#held, { image, maxSide, prepared }].slice(-HELD);
		(this.#worker ??= this.#start()).postMessage({ id, image, maxSide } satisfies PrepareAsk);
	}

	/** The picture made ready; undefined where it is not held, or went wrong. */
	async take(image: Blob, maxSide = 0): Coming {
		const taken = this.#heldOf(image, maxSide);
		this.#held = this.#held.filter((each) => each !== taken);
		return taken?.prepared;
	}

	/** Let go of it all. */
	end(): void {
		this.#worker?.terminate();
		this.#worker = undefined;
		this.#held = [];
		for (const tell of this.#tell.values()) tell();
		this.#tell.clear();
	}

	#heldOf(image: Blob, maxSide: number) {
		return this.#held.find((each) => each.image === image && each.maxSide === maxSide);
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-prepare.ts', import.meta.url), { type: 'module', name: 'prepare' }),
			'next page',
		);
		worker.addEventListener('message', ({ data: { id, prepared } }: MessageEvent<PrepareAnswer>) => {
			this.#tell.get(id)?.(prepared);
			this.#tell.delete(id);
		});
		// It could not be started, or broke: the reader makes its pages ready by itself.
		worker.addEventListener('error', () => this.end());
		return worker;
	}
}
