import type { CallToolResult } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byLines, opening } from '../src/reading.fixtures.ts';
import { inReader, ORDER, READING, type Reading, type Wanted } from '../src/wire.ts';
import { Session, type Tools } from './session.svelte.ts';
import { Steering, type Said } from './steering.ts';

const NAMES = Array.from({ length: 30 }, (_, i) => i.toString(16).padStart(16, '0'));

/** What the server says to who asks; it is asked for by the test. */
const questions: {
	args: Record<string, unknown>;
	signal: AbortSignal;
	answer: PromiseWithResolvers<CallToolResult>;
}[] = [];
const reads = vi.fn<Tools['call']>();
const call: Tools['call'] = (name, args, signal, onnews) => {
	if (name !== 'what_to_show') return reads(name, args, signal, onnews);
	const answer = Promise.withResolvers<CallToolResult>();
	signal.addEventListener('abort', () => answer.reject(signal.reason));
	questions.push({ args, signal, answer });
	return answer.promise;
};
const told = vi.fn<(text: string) => void>();
const showed = vi.fn<(wanted: Wanted) => Said>();

let session: Session;
let steering: Steering;

const answerWith = (reading: Reading, name = NAMES[0]!): CallToolResult => ({
	content: [{ type: 'text', text: `The text.\n\n${inReader(name)}` }],
	_meta: { [READING]: reading },
});
const order = (id: number, wanted: Wanted): CallToolResult => ({
	content: [],
	_meta: { [ORDER]: { order: { id, wanted } } },
});
const nothing: CallToolResult = { content: [], _meta: { [ORDER]: {} } };
/** The question of that number, once it is asked. */
const question = async (n: number) => {
	await vi.waitUntil(() => questions.length > n);
	return questions[n]!;
};

beforeEach(() => {
	vi.resetAllMocks();
	questions.length = 0;
	showed.mockReturnValue({ text: 'It is in view.' });
	session = new Session({ call }, { read: told });
	steering = new Steering({ call }, session);
	steering.offer(showed);
});
afterEach(() => {
	steering.stop();
	vi.useRealTimers();
});

describe('a reader that is open', () => {
	beforeEach(() => {
		steering.start();
		session.answered(answerWith(opening));
	});

	it('asks what it is to show, shows it, and says so with its next question', async () => {
		const first = await question(0);
		expect(first.args).toEqual({ names: [NAMES[0]], shown: undefined });
		first.answer.resolve(order(7, { line: 2 }));
		const second = await question(1);
		expect(showed).toHaveBeenCalledExactlyOnceWith({ line: 2 });
		expect(second.args).toEqual({
			names: [NAMES[0]],
			shown: { id: 7, text: 'It is in view.' },
		});
		second.answer.resolve(nothing);
		expect((await question(2)).args.shown).toBeUndefined();
	});

	it('says it once more where that did not arrive, and does not do it twice', async () => {
		(await question(0)).answer.resolve(order(7, { line: 2 }));
		(await question(1)).answer.resolve(order(7, { line: 2 }));
		expect((await question(2)).args.shown).toMatchObject({ id: 7 });
		expect(showed).toHaveBeenCalledOnce();
	});

	it('asks by a new name at once', async () => {
		const first = await question(0);
		reads.mockResolvedValue(answerWith(opening, NAMES[1]));
		await session.read({ source: 'A0065848', scan: 11 });
		expect(first.signal.aborted).toBe(true);
		expect((await question(1)).args.names).toEqual([NAMES[0], NAMES[1]]);
		// It is the same one.
		session.onnamed!(NAMES[1]!);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(questions).toHaveLength(2);
	});

	it('goes by its first name, and by the latest', async () => {
		for (const name of NAMES) session.onnamed!(name);
		await vi.waitUntil(() => (questions.at(-1)!.args.names as string[]).at(-1) === NAMES[29]);
		expect(questions.at(-1)!.args.names).toEqual([NAMES[0], ...NAMES.slice(11)]);
	});

	it('is quiet while nobody sees it, and asks again when somebody does', async () => {
		const { signal } = await question(0);
		steering.stop();
		expect(signal.aborted).toBe(true);
		await vi.waitUntil(() => true);
		expect(questions).toHaveLength(1);
		steering.start();
		await question(1);
	});

	it.each([
		['another one asks in its place', { content: [], _meta: { [ORDER]: { isOver: true } } }],
		['the server does not know what it asks', { content: [], isError: true }],
		['the server refuses it', { content: [], isError: true, _meta: { [ORDER]: {} } }],
		['the chat keeps the answer to itself', { content: [] }],
	])('asks no more where %s', async (_, answer) => {
		vi.useFakeTimers();
		questions[0]!.answer.resolve(answer);
		await vi.advanceTimersByTimeAsync(600_000);
		expect(questions).toHaveLength(1);
	});

	it('tries again later where no answer comes, and gives up after a while', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (const [i, pause] of [2000, 4000, 8000, 16_000, 32_000].entries()) {
			questions[i]!.answer.reject(new Error('no connection'));
			await vi.advanceTimersByTimeAsync(pause - 1);
			expect(questions).toHaveLength(i + 1);
			await vi.advanceTimersByTimeAsync(1);
			expect(questions).toHaveLength(i + 2);
		}
		questions[5]!.answer.reject(new Error('no connection'));
		await vi.advanceTimersByTimeAsync(600_000);
		expect(questions).toHaveLength(6);
	});

	it('has all its tries again once an answer came', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (const comes of [false, false, false, true, false, false, false]) {
			if (comes) questions.at(-1)!.answer.resolve(nothing);
			else questions.at(-1)!.answer.reject(new Error('no connection'));
			await vi.advanceTimersByTimeAsync(8000);
		}
		expect(questions).toHaveLength(8);
	});
});

it('a reader that has no name asks nothing', async () => {
	steering.start();
	session.answered({ content: [{ type: 'text', text: 'Anno 1688' }] });
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(questions).toHaveLength(0);
});

describe('what is wanted', () => {
	it('is on another scan: it is read first, and its text given to the model', async () => {
		session.answered(answerWith(opening));
		reads.mockResolvedValue(answerWith(byLines, NAMES[1]));
		const said = await steering.show({ scan: 11, side: 'left', find: ['ney'] });
		expect(reads.mock.calls[0]!.slice(0, 2)).toEqual([
			'read_page',
			{ source: 'A0065848', scan: 11, side: undefined, find: undefined },
		]);
		expect(session.shown).toMatchObject({ is: 'page', reading: byLines });
		expect(showed).toHaveBeenCalledExactlyOnceWith({ scan: 11, side: 'left', find: ['ney'] });
		expect(said).toEqual({
			text: `It is in view.\n\nThe text.\n\n${inReader(NAMES[1]!)}`,
		});
		// It has it already.
		expect(told).not.toHaveBeenCalled();
	});

	it('is on the scan that is open: nothing is read', async () => {
		session.answered(answerWith(opening));
		const { shown } = session;
		await steering.show({ scan: 10, side: 'right' });
		expect(reads).not.toHaveBeenCalled();
		expect(showed).toHaveBeenCalledOnce();
		expect(session.shown).toBe(shown);
	});

	it('is on the half of the scan that was not read', async () => {
		const half = { ...opening, pages: [opening.pages[0]!] };
		session.answered(answerWith(half));
		reads.mockResolvedValue(answerWith(opening));
		await steering.show({ side: 'right' });
		expect(reads.mock.calls[0]![1]).toMatchObject({ source: 'A0065848', scan: 10 });
		reads.mockClear();
		// One that is not cut has no other half.
		session = new Session({ call }, { read: told });
		steering = new Steering({ call }, session);
		steering.offer(showed);
		session.answered(answerWith(byLines));
		showed.mockClear();
		await steering.show({ side: 'right' });
		expect(reads).not.toHaveBeenCalled();
		expect(showed).toHaveBeenCalledOnce();
	});

	it('is on the other half of a picture that is in no volume', async () => {
		const left = { ...byLines, pages: [{ ...byLines.pages[0]!, side: 'left' as const }] };
		session.answered(answerWith(left));
		reads.mockResolvedValue(answerWith(byLines));
		await steering.show({ side: 'right' });
		expect(reads.mock.calls[0]![1]).toMatchObject({ source: 'letter.jpg', scan: undefined });
	});

	it('is refused in words where there is nothing to show it on', async () => {
		expect(await steering.show({ line: 1 })).toMatchObject({
			isError: true,
			text: expect.stringContaining('No page is open'),
		});
		session.answered(answerWith(byLines));
		expect(await steering.show({ scan: 2 })).toMatchObject({
			isError: true,
			text: expect.stringContaining('letter.jpg is a single picture'),
		});
		expect(showed).not.toHaveBeenCalled();
	});

	it('comes to nothing where the scan cannot be read, or the person has gone on', async () => {
		session.answered(answerWith(opening));
		reads.mockResolvedValueOnce({
			content: [{ type: 'text', text: 'The model server cannot be reached.' }],
			isError: true,
		});
		expect(await steering.show({ scan: 11 })).toEqual({
			isError: true,
			text: 'It could not be read. The model server cannot be reached.',
		});
		// The person has the page again that was open.
		expect(session.shown).toMatchObject({ is: 'page', reading: opening });
		vi.spyOn(console, 'error').mockImplementation(() => {});
		reads.mockRejectedValueOnce(new Error('timed out'));
		expect((await steering.show({ scan: 11 })).text).toBe(
			'It could not be read. The chat did not bring an answer.',
		);
		session = new Session({ call }, { read: told });
		steering = new Steering({ call }, session);
		session.answered(answerWith(opening));
		reads.mockReturnValueOnce(new Promise(() => {}));
		const answer = Promise.withResolvers<CallToolResult>();
		reads.mockReset();
		reads.mockReturnValueOnce(answer.promise);
		const said = steering.show({ scan: 11 });
		session.restart();
		answer.resolve(answerWith(opening));
		expect(await said).toMatchObject({ isError: true, text: expect.stringContaining('gone on') });
	});

	it('takes away what lies over the page, but no scan that the person is having read', async () => {
		session.answered(answerWith(opening));
		session.restart();
		await steering.show({ line: 1 });
		expect(session.shown.is).toBe('page');
		expect(showed).toHaveBeenCalledOnce();
		reads.mockReturnValueOnce(new Promise(() => {}));
		void session.read({ source: 'A0065848', scan: 11 });
		expect(await steering.show({ line: 1 })).toMatchObject({
			isError: true,
			text: expect.stringContaining('having another scan read'),
		});
		expect(session.shown.is).toBe('reading');
		expect(showed).toHaveBeenCalledOnce();
	});

	it('is not shown by a page that is closed', async () => {
		const close = steering.offer(showed);
		session.answered(answerWith(opening));
		close();
		expect(await steering.show({})).toEqual({ isError: true, text: 'The reader was closed.' });
		const [one, two] = [vi.fn(() => ({ text: 'one' })), vi.fn(() => ({ text: 'two' }))];
		const closeOne = steering.offer(one);
		steering.offer(two);
		closeOne();
		expect(await steering.show({})).toEqual({ text: 'two' });
		expect(one).not.toHaveBeenCalled();
	});
});
