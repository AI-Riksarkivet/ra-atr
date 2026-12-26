import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DecodeDropped,
	PictureDecoder,
	type PictureAnswer,
	type PictureJob,
} from './picture-decode.ts';

const bitmap = (name: string) => ({ name, close: vi.fn<() => void>() }) as unknown as ImageBitmap;
const jobOf = (name: string): PictureJob => ({ bytes: new Blob([name]), options: {} });
const always = () => true;

/** A worker that the test speaks for. */
class StandIn {
	static made: StandIn[] = [];
	onmessage: ((event: { data: PictureAnswer }) => void) | null = null;
	onerror: ((event: { preventDefault(): void; message: string }) => void) | null = null;
	postMessage = vi.fn<(message: { id: number; job: PictureJob }) => void>();
	terminate = vi.fn<() => void>();
	constructor() {
		StandIn.made.push(this);
	}
	answer(about: Partial<PictureAnswer>): void {
		const { id } = this.postMessage.mock.calls.at(-1)![0];
		this.onmessage!({ data: { id, bitmap: null, error: null, ...about } });
	}
	break(): void {
		this.onerror!({ preventDefault() {}, message: 'gone' });
	}
}
/** What decodes on the page's own thread. */
const here = vi.fn<(bytes: Blob) => Promise<ImageBitmap>>();

beforeEach(() => {
	StandIn.made = [];
	here.mockReset();
	vi.stubGlobal('Worker', StandIn);
	vi.stubGlobal('createImageBitmap', here);
});
afterEach(() => vi.unstubAllGlobals());

describe('decoding in a worker', () => {
	it('does one job after the other in the same worker', async () => {
		const decoder = new PictureDecoder();
		const [first, second] = ['a', 'b'].map((name) => decoder.decode(jobOf(name), always));
		const [worker] = StandIn.made as [StandIn];
		expect(worker.postMessage).toHaveBeenCalledTimes(1);
		const a = bitmap('a');
		worker.answer({ bitmap: a });
		expect(await first).toBe(a);
		worker.answer({ error: 'no picture' });
		await expect(second).rejects.toThrow('no picture');
		expect(StandIn.made).toHaveLength(1);
		expect(here).not.toHaveBeenCalled();
	});

	it('starts another worker after one that broke down', async () => {
		const decoder = new PictureDecoder();
		const first = decoder.decode(jobOf('a'), always);
		StandIn.made[0]!.answer({ bitmap: bitmap('a') });
		await first;
		const second = decoder.decode(jobOf('b'), always);
		StandIn.made[0]!.break();
		await expect(second).rejects.toThrow('stopped: gone');
		void decoder.decode(jobOf('c'), always);
		expect(StandIn.made).toHaveLength(2);
		expect(here).not.toHaveBeenCalled();
	});

	it('drops what nobody wants any more, and everything once it is closed', async () => {
		const decoder = new PictureDecoder();
		const running = decoder.decode(jobOf('a'), always);
		const unwanted = decoder.decode(jobOf('b'), () => false);
		StandIn.made[0]!.answer({ bitmap: bitmap('a') });
		await running;
		await expect(unwanted).rejects.toBeInstanceOf(DecodeDropped);
		const last = decoder.decode(jobOf('c'), always);
		decoder.close();
		await expect(last).rejects.toBeInstanceOf(DecodeDropped);
		await expect(decoder.decode(jobOf('d'), always)).rejects.toBeInstanceOf(DecodeDropped);
	});
});

describe('decoding where the page may start no worker', () => {
	const inTurn = async (decoder: PictureDecoder) => {
		const waits = Promise.withResolvers<ImageBitmap>();
		here.mockReturnValueOnce(waits.promise).mockRejectedValueOnce(new Error('no picture'));
		const [first, second] = ['a', 'b'].map((name) => decoder.decode(jobOf(name), always));
		return { waits, first: first!, second: second!.catch((error: Error) => error) };
	};

	it.each([
		['the browser says so at once', true],
		['the worker does not come', false],
	])('happens on its own thread, one job after the other: %s', async (_, isAtOnce) => {
		const refused = vi.fn<() => void>();
		if (isAtOnce)
			vi.stubGlobal(
				'Worker',
				class {
					constructor() {
						refused();
						throw new DOMException('refused', 'SecurityError');
					}
				},
			);
		const decoder = new PictureDecoder();
		const { waits, first, second } = await inTurn(decoder);
		if (!isAtOnce) StandIn.made[0]!.break();
		expect(here).toHaveBeenCalledTimes(1);
		const a = bitmap('a');
		waits.resolve(a);
		expect(await first).toBe(a);
		expect(await second).toMatchObject({ message: 'Error: no picture' });
		// It does not try for a worker again.
		expect(StandIn.made.length + refused.mock.calls.length).toBe(1);
	});

	it('closes a picture that comes after the decoder was', async () => {
		vi.stubGlobal('Worker', undefined);
		const decoder = new PictureDecoder();
		const { waits, first } = await inTurn(decoder);
		decoder.close();
		await expect(first).rejects.toBeInstanceOf(DecodeDropped);
		const a = bitmap('a');
		waits.resolve(a);
		await vi.waitUntil(() => vi.mocked(a.close).mock.calls.length > 0);
	});
});
