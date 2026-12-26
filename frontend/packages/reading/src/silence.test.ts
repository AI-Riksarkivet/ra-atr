import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EndpointError, type EndpointProblem } from './asking.ts';
import { Silence } from './silence.ts';

const minutes = (n: number) => vi.advanceTimersByTimeAsync(60_000 * n);
const failsAs = (problem: EndpointProblem) => new EndpointError(problem);

/** The questions so far, for the test to answer. */
let questions: (PromiseWithResolvers<unknown> & { signal: AbortSignal })[];
let silence: Silence;

beforeEach(() => {
	vi.useFakeTimers();
	questions = [];
	silence = new Silence((signal) => {
		const question = { ...Promise.withResolvers<unknown>(), signal };
		questions.push(question);
		return question.promise;
	});
});
afterEach(() => {
	expect(vi.getTimerCount()).toBe(0);
	vi.useRealTimers();
});

it('asks nothing of a server that says something every minute', async () => {
	const ask = silence.follow();
	for (let i = 0; i < 5; i++) {
		await minutes(0.99);
		ask.heard();
	}
	expect(questions).toEqual([]);
	ask.end();
});

it('waits on for as long as it has any answer to whether it is there', async () => {
	const ask = silence.follow();
	await minutes(0.99);
	expect(questions).toHaveLength(0);
	await minutes(0.02);
	expect(questions).toHaveLength(1);
	await minutes(10);
	questions[0]!.resolve({ data: [] });
	await minutes(0.99);
	expect(questions).toHaveLength(1);
	await minutes(0.02);
	for (const problem of ['busy', 'key', 'answer', 'closed'] as const) {
		questions.at(-1)!.reject(failsAs(problem));
		await minutes(1);
	}
	questions.at(-1)!.reject(new TypeError('odd'));
	await minutes(1);
	expect(questions).toHaveLength(7);
	expect(ask.signal.aborted).toBe(false);
	ask.end();
});

describe('a server is gone', () => {
	it('when it cannot be reached', async () => {
		const ask = silence.follow();
		await minutes(1);
		questions[0]!.reject(failsAs('unreachable'));
		await minutes(0);
		expect(ask.signal.reason).toMatchObject({ problem: 'unreachable' });
		ask.end();
	});

	it('when it has said nothing for a quarter of an hour, to anything', async () => {
		const asks = [silence.follow()];
		await minutes(5);
		// One that is asked for later has no longer.
		asks.push(silence.follow());
		await minutes(9.99);
		expect(asks.map(({ signal }) => signal.aborted)).toEqual([false, false]);
		await minutes(0.02);
		for (const { signal } of asks) expect(signal.reason).toMatchObject({ problem: 'unreachable' });
		expect(questions.map(({ signal }) => signal.aborted)).toEqual([true]);
		for (const { end } of asks) end();
	});

	it('and may be asked again when it is back', async () => {
		const ask = silence.follow();
		await minutes(15);
		ask.end();
		const next = silence.follow();
		expect(next.signal.aborted).toBe(false);
		await minutes(0.99);
		expect(questions).toHaveLength(1);
		next.end();
	});
});

it('takes what it says to one for a sign to all', async () => {
	const [one, other] = [silence.follow(), silence.follow()];
	await minutes(14);
	one.heard();
	expect(questions.map(({ signal }) => signal.aborted)).toEqual([true]);
	one.end();
	// What comes of that question now is no news.
	questions[0]!.reject(failsAs('unreachable'));
	await minutes(14.99);
	expect(other.signal.aborted).toBe(false);
	await minutes(0.02);
	expect(other.signal.aborted).toBe(true);
	other.end();
});

it('asks nothing for what is answered, and ends the question', async () => {
	silence.follow().end();
	await minutes(2);
	expect(questions).toEqual([]);
	const ask = silence.follow();
	await minutes(2);
	ask.end();
	expect(questions.map(({ signal }) => signal.aborted)).toEqual([true]);
	questions[0]!.resolve({});
	await minutes(2);
	expect(questions).toHaveLength(1);
});

it('ends an ask that is stopped', () => {
	const stop = new AbortController();
	const [ask, other] = [silence.follow(stop.signal), silence.follow()];
	stop.abort();
	expect(ask.signal.reason).toMatchObject({ name: 'AbortError' });
	expect(other.signal.aborted).toBe(false);
	for (const { end } of [ask, other]) end();
});
