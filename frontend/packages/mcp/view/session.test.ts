import type { CallToolResult } from '@modelcontextprotocol/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byLines, opening } from '../src/reading.fixtures.ts';
import { inReader, READING } from '../src/wire.ts';
import { dataIn, Session, type Tools } from './session.svelte.ts';

const result = (text: string, more: Partial<CallToolResult> = {}): CallToolResult => ({
	content: [{ type: 'text', text }],
	...more,
});
const page = result('Anno 1688', { _meta: { [READING]: opening } });
const refusal = result('The model server cannot be reached.', { isError: true });

const call = vi.fn<Tools['call']>();
const told = vi.fn<(text: string) => void>();
let session: Session;

beforeEach(() => {
	vi.resetAllMocks();
	session = new Session({ call }, { read: told });
});

describe('what the chat has had read', () => {
	it('is waited for, and then shown', () => {
		expect(session.shown).toEqual({ is: 'waiting' });
		session.asked({ source: 'A0065848_00010', side: 'left', find: ['ney'] });
		expect(session.shown).toMatchObject({
			is: 'reading',
			asked: { side: 'left', find: ['ney'] },
			news: null,
		});
		session.answered(page);
		expect(session.shown).toMatchObject({
			is: 'page',
			asked: { source: 'A0065848_00010' },
			reading: opening,
		});
		expect(told).not.toHaveBeenCalled();
	});

	it('is asked for once more, where the chat hands on the text alone', async () => {
		call.mockResolvedValue(page);
		session.asked({ source: 'A0065848_00010', side: 'left' });
		session.answered(result('Anno 1688'));
		expect(session.shown).toMatchObject({ is: 'reading', asked: { side: 'left' } });
		await vi.waitUntil(() => session.shown.is === 'page');
		expect(call).toHaveBeenCalledOnce();
		// The model has its text from the chat.
		expect(told).not.toHaveBeenCalled();
	});

	it('is not taken for a page where it is none', () => {
		session.answered(result('Anno 1688', { _meta: { [READING]: { pages: 'none' } } }));
		expect(session.shown).toEqual({ is: 'start' });
	});

	it('is shown too where the chat never said what it asked for', () => {
		session.answered(page);
		expect(session.shown).toMatchObject({ is: 'page', asked: null });
	});

	it('is why nothing came of it, in the server’s words', () => {
		session.asked({ source: 'A0065848_00010' });
		session.answered(refusal);
		expect(session.shown).toMatchObject({
			is: 'failure',
			asked: { source: 'A0065848_00010' },
			why: 'The model server cannot be reached.',
		});
	});

	it('is nothing, where the reader was only opened, or the chat waits no longer', () => {
		session.asked({});
		expect(session.shown).toEqual({ is: 'start' });
		session.answered(result('The reader is open.'));
		expect(session.shown).toEqual({ is: 'start' });
		session.asked({ source: 'A0065848_00010' });
		session.cancelled();
		expect(session.shown).toEqual({ is: 'start' });
	});

	it('is nothing either, where all that is known is that the reader was opened', () => {
		session.answered(result('The reader is open.'));
		expect(session.shown).toEqual({ is: 'start' });
	});

	it('is not waited for by who has turned to something else', () => {
		session.asked({ source: 'A0065848_00010' });
		session.restart();
		session.answered(page);
		expect(session.shown).toEqual({ is: 'start' });
	});

	it('failed without a word', () => {
		session.answered({ content: [], isError: true });
		expect(session.shown).toEqual({ is: 'failure', asked: null, why: null });
	});
});

describe('what a person has read here', () => {
	const asked = { source: 'A0065848', scan: 11, side: 'left' as const, find: ['Nils'] };

	it('is asked of the server, and told to the model', async () => {
		const answer = Promise.withResolvers<CallToolResult>();
		call.mockImplementation((_name, _args, _signal, onnews) => {
			onnews?.('700 characters so far');
			return answer.promise;
		});
		const reading = session.read(asked);
		expect(session.shown).toEqual({ is: 'reading', asked, news: '700 characters so far' });
		answer.resolve(page);
		await reading;
		expect(call.mock.calls[0]!.slice(0, 2)).toEqual([
			'read_page',
			{ source: 'A0065848', scan: 11, side: 'left', find: ['Nils'] },
		]);
		expect(session.shown).toMatchObject({ is: 'page', asked });
		expect(told).toHaveBeenCalledExactlyOnceWith('Anno 1688');
	});

	it('may be a picture of their own', async () => {
		call.mockResolvedValue(page);
		const picture = { name: 'letter.jpg', address: 'data:image/jpeg;base64,/9j/' };
		await session.read({ source: 'letter.jpg', picture });
		expect(call.mock.calls[0]!.slice(0, 2)).toEqual([
			'read_picture',
			{ name: 'letter.jpg', mimeType: 'image/jpeg', data: '/9j/' },
		]);
		expect(session.shown).toMatchObject({ asked: { picture } });
	});

	it('takes the place of what the chat still waits for', async () => {
		session.asked({ source: 'A0065848_00010' });
		call.mockResolvedValue(page);
		await session.read(asked);
		session.asked({ source: 'A0065848_00010' });
		session.answered(refusal);
		session.cancelled();
		expect(session.shown).toMatchObject({ is: 'page', asked });
	});

	it('is stopped by the next, and says nothing any more', async () => {
		const first = Promise.withResolvers<CallToolResult>();
		let news = (_message: string): void => {};
		call.mockImplementationOnce((_name, _args, _signal, onnews) => {
			news = onnews!;
			return first.promise;
		});
		const slow = session.read({ source: 'A0065848', scan: 10 });
		call.mockResolvedValueOnce(page);
		await session.read(asked);
		expect(call.mock.calls[0]![2].aborted).toBe(true);
		expect(call.mock.calls[1]![2].aborted).toBe(false);
		news('900 characters so far');
		first.resolve(refusal);
		await slow;
		expect(session.shown).toMatchObject({ is: 'page', asked });
		expect(told).toHaveBeenCalledOnce();
	});

	it('is let go of', async () => {
		const answer = Promise.withResolvers<CallToolResult>();
		call.mockReturnValue(answer.promise);
		const reading = session.read(asked);
		expect(session.shown).toEqual({ is: 'reading', asked, news: null });
		session.restart();
		expect(session.shown).toEqual({ is: 'start' });
		answer.reject(new Error('aborted'));
		await reading;
		expect(session.shown).toEqual({ is: 'start' });
		session.answered(page);
		expect(session.shown).toEqual({ is: 'start' });
	});

	it('is told to nobody where it failed', async () => {
		call.mockResolvedValueOnce(refusal);
		await session.read(asked);
		expect(session.shown).toMatchObject({ is: 'failure', asked, why: /reached/ });
		const written = vi.spyOn(console, 'error').mockImplementation(() => {});
		call.mockRejectedValueOnce(new Error('timeout'));
		await session.read(asked);
		expect(session.shown).toEqual({ is: 'failure', asked, why: null });
		expect(written).toHaveBeenCalledOnce();
		expect(told).not.toHaveBeenCalled();
	});
});

describe('the scan that is open', () => {
	const next = { source: 'A0065848', scan: 11 };
	const open = { asked: null, reading: opening };
	beforeEach(() => session.answered(page));

	it('stays behind the next one while that is read, and where nothing comes of it', async () => {
		const answer = Promise.withResolvers<CallToolResult>();
		call.mockReturnValueOnce(answer.promise);
		const reading = session.read(next);
		expect(session.shown).toMatchObject({ is: 'reading', asked: next });
		expect(session.last).toEqual(open);
		answer.resolve(refusal);
		await reading;
		expect(session.shown).toMatchObject({ is: 'failure', asked: next });
		expect(session.last).toEqual(open);
		session.stop();
		expect(session.shown).toEqual({ is: 'page', ...open });
	});

	it('is there again when the next one is stopped', async () => {
		const answer = Promise.withResolvers<CallToolResult>();
		call.mockReturnValueOnce(answer.promise);
		const reading = session.read(next);
		session.stop();
		expect(call.mock.calls[0]![2].aborted).toBe(true);
		answer.resolve(page);
		await reading;
		expect(session.shown).toEqual({ is: 'page', ...open });
	});

	it('is there again after a look at where one can ask', () => {
		session.restart();
		expect(session.shown).toEqual({ is: 'start' });
		session.stop();
		expect(session.shown).toEqual({ is: 'page', ...open });
	});

	it('is another once that has been read', async () => {
		call.mockResolvedValueOnce(result('Letter', { _meta: { [READING]: byLines } }));
		await session.read(next);
		expect(session.last).toEqual({ asked: next, reading: byLines });
	});

	it('stays where a file is none that can be read', () => {
		session.refuse('“notes.txt” is no picture.');
		expect(session.shown).toEqual({
			is: 'failure',
			asked: null,
			why: '“notes.txt” is no picture.',
		});
		expect(session.last).toEqual(open);
	});
});

it('goes to where one can ask, when the first reading is stopped', async () => {
	call.mockReturnValueOnce(new Promise(() => {}));
	void session.read({ source: 'A0065848', scan: 11 });
	session.stop();
	expect([session.shown, session.last]).toEqual([{ is: 'start' }, null]);
});

describe('the names that the model knows this reader by', () => {
	const named = vi.fn<(name: string) => void>();
	beforeEach(() => (session.onnamed = named));

	it('stand in every answer, the chat’s own and those to the person', async () => {
		session.asked({});
		session.answered(result(`Open.\n\n${inReader('0123456789abcdef')}`));
		call.mockResolvedValue({
			...page,
			content: [{ type: 'text', text: `Anno\n\n${inReader('fedcba9876543210')}` }],
		});
		await session.read({ source: 'A0065848_00010' });
		expect(named.mock.calls).toEqual([['0123456789abcdef'], ['fedcba9876543210']]);
	});

	it('are none where the server gives none', () => {
		session.answered(page);
		expect(named).not.toHaveBeenCalled();
	});
});

it('reads and shows without a word to the model for who tells it themselves', async () => {
	call.mockResolvedValueOnce(page);
	expect(await session.open({ source: 'A0065848', scan: 11 })).toBe('Anno 1688');
	expect(session.shown).toMatchObject({ is: 'page' });
	call.mockResolvedValueOnce(refusal);
	expect(await session.open({ source: 'A0065848', scan: 12 })).toBeNull();
	expect(told).not.toHaveBeenCalled();
});

it('takes apart an address that holds a picture itself', () => {
	expect(dataIn('data:image/jpeg;base64,/9j/')).toEqual({ mimeType: 'image/jpeg', data: '/9j/' });
});
