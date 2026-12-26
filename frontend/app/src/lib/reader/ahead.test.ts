// @vitest-environment node
/** ra-atr's own. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrepareAnswer, PrepareAsk } from '../../worker-prepare';
import { Ahead } from './ahead';
import type { Prepared } from './prepare';

/** A worker that is done with a picture when the test says so. */
class StandIn extends EventTarget {
	asked: PrepareAsk[] = [];
	isOff = false;
	constructor() {
		super();
		workers.push(this);
	}
	postMessage(ask: PrepareAsk): void {
		this.asked.push(ask);
	}
	terminate(): void {
		this.isOff = true;
	}
	answer(ask: number, prepared: Prepared | undefined): void {
		const data: PrepareAnswer = { id: this.asked[ask].id, prepared };
		this.dispatchEvent(Object.assign(new Event('message'), { data }));
	}
}
const workers: StandIn[] = [];
const [one, two, three] = ['one', 'two', 'three'].map((name) => new Blob([name]));
const made = (width: number) => ({ width }) as Prepared;

let ahead: Ahead;
beforeEach(() => {
	workers.length = 0;
	vi.stubGlobal('Worker', StandIn);
	ahead = new Ahead();
});
afterEach(() => vi.unstubAllGlobals());

describe('the page that is read next', () => {
	it('is made ready once, and taken once', async () => {
		ahead.begin(one, 1536);
		ahead.begin(one, 1536);
		const taken = ahead.take(one, 1536);
		const [worker] = workers;
		expect(worker.asked).toMatchObject([{ image: one, maxSide: 1536 }]);
		worker.answer(0, made(1));
		expect(await taken).toEqual({ width: 1 });
		expect(await ahead.take(one, 1536)).toBeUndefined();
	});

	it('is another one than was made ready, or of another size', async () => {
		ahead.begin(one);
		expect(await ahead.take(two)).toBeUndefined();
		expect(await ahead.take(one, 1536)).toBeUndefined();
		workers[0].answer(0, made(1));
		// It is still there for its turn.
		expect(await ahead.take(one)).toEqual({ width: 1 });
	});

	it('may be begun before the one whose turn it is was taken', async () => {
		ahead.begin(one);
		ahead.begin(two);
		const taken = [ahead.take(one), ahead.take(two)];
		const [worker, ...others] = workers;
		expect(others).toEqual([]);
		worker.answer(0, made(1));
		worker.answer(1, made(2));
		expect(await Promise.all(taken)).toEqual([{ width: 1 }, { width: 2 }]);
	});

	it('takes the place of the one that has waited longest', async () => {
		for (const each of [one, two, three]) ahead.begin(each);
		const taken = [one, two, three].map((each) => ahead.take(each));
		for (const i of [0, 1, 2]) workers[0].answer(i, made(i + 1));
		expect(await Promise.all(taken)).toEqual([undefined, { width: 2 }, { width: 3 }]);
	});

	it('is left to the reader where it goes wrong', async () => {
		ahead.begin(one);
		const taken = ahead.take(one);
		workers[0].answer(0, undefined);
		expect(await taken).toBeUndefined();
	});

	it('is left to the reader where the worker cannot be started, and tried again for the next', async () => {
		ahead.begin(one);
		const taken = ahead.take(one);
		workers[0].dispatchEvent(new Event('error'));
		expect(await taken).toBeUndefined();
		expect(workers[0].isOff).toBe(true);
		ahead.begin(two);
		workers[1].answer(0, made(2));
		expect(await ahead.take(two)).toEqual({ width: 2 });
	});

	it('is let go of with the model', async () => {
		ahead.begin(one);
		const taken = ahead.take(one);
		ahead.begin(two);
		ahead.end();
		expect(await taken).toBeUndefined();
		expect(await ahead.take(two)).toBeUndefined();
		expect(workers[0].isOff).toBe(true);
		// And made ready by another worker when there is one again.
		ahead.begin(one);
		ahead.end();
		ahead.begin(one);
		workers[2].answer(0, made(1));
		expect(await ahead.take(one)).toEqual({ width: 1 });
	});
});
