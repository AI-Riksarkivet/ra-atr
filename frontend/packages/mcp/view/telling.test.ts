import type { ContentBlock } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byLines, opening } from '../src/reading.fixtures.ts';
import { pointedAt, readHere, Telling } from './telling.ts';

const reading = (scan: number, length = 100): string =>
	`Domböcker. Scan ${scan}\n${'a'.repeat(length)} end of ${scan}`;
const picture = async () => ({ mimeType: 'image/jpeg', data: '/9j/' });

describe('what was read here', () => {
	it('is told whole, the latest last', () => {
		expect(readHere([])).toBe('');
		expect(readHere([reading(1), reading(2)])).toBe(
			`The user has had this read in the reader:\n\n${reading(1)}\n\n${reading(2)}`,
		);
	});

	it('is only named where there is no room for it any more, but for the page that is open', () => {
		const told = readHere([reading(1, 8000), reading(2, 8000), reading(3, 20_000)]);
		expect(told).toContain('end of 3');
		expect(told).not.toMatch(/end of [12]/);
		expect(told).toContain('Domböcker. Scan 1\n\nDomböcker. Scan 2\n\nDomböcker. Scan 3\naaa');
		expect(readHere([reading(1, 8000), reading(2, 6000)])).toContain('end of 1');
	});
});

it('says where it is that a person points at, and what its marks mean', () => {
	expect(pointedAt(opening, 1, 'line 3:\n\noch[?] sedan', null)).toEqual({
		text:
			'In the reader (Domböcker, scan 10 (A0065848_00010), the right page) the user points at line 3:\n\noch[?] sedan\n\n' +
			'“[?]” stands behind words that the model that read the page was not sure of.',
		picture: null,
	});
	expect(pointedAt(byLines, 0, 'line 1:\n\nKära syster', null).text).toBe(
		'In the reader (letter.jpg) the user points at line 1:\n\nKära syster',
	);
});

describe('the chat’s model', () => {
	const tell = vi.fn<(content: ContentBlock[]) => void>();
	const texts = () => tell.mock.calls.map(([[first]]) => first?.type === 'text' && first.text);
	let telling: Telling;

	beforeEach(() => {
		vi.useFakeTimers();
		tell.mockReset();
		telling = new Telling(tell);
	});
	afterEach(() => {
		vi.useRealTimers();
	});
	const pause = () => vi.advanceTimersByTimeAsync(500);

	it('is told all that holds every time, since it keeps only the last', async () => {
		telling.read(reading(1));
		await pause();
		telling.point({ text: 'the user points at line 3', picture: null });
		await pause();
		expect(texts()).toEqual([
			readHere([reading(1)]),
			`${readHere([reading(1)])}\n\nthe user points at line 3`,
		]);
	});

	it('hears of the same scan once, however often it was read', async () => {
		telling.read(reading(1, 10));
		telling.read(reading(2));
		telling.read(reading(1, 20));
		await pause();
		expect(texts()).toEqual([readHere([reading(2), reading(1, 20)])]);
	});

	it('hears of the place where a person stays, and once', async () => {
		telling.point({ text: 'line 1', picture: null });
		await vi.advanceTimersByTimeAsync(100);
		telling.point({ text: 'line 2', picture: null });
		await pause();
		telling.point({ text: 'line 2', picture: null });
		await pause();
		expect(texts()).toEqual(['line 2']);
	});

	it('sees it too, where the chat shows it pictures', async () => {
		telling.point({ text: 'line 1', picture });
		await pause();
		expect(tell).toHaveBeenCalledExactlyOnceWith([
			{ type: 'text', text: 'line 1\n\nThe picture shows it on the page.' },
			{ type: 'image', mimeType: 'image/jpeg', data: '/9j/' },
		]);
	});

	it('is told without the picture, where none could be made', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		telling.point({ text: 'line 1', picture: () => Promise.reject(new Error('no canvas')) });
		await pause();
		telling.point({ text: 'line 2', picture: async () => null });
		await pause();
		expect(tell.mock.calls.map(([content]) => content)).toEqual([
			[{ type: 'text', text: 'line 1' }],
			[{ type: 'text', text: 'line 2' }],
		]);
	});

	it('is not told what a person has turned away from while its picture was made', async () => {
		const slow = Promise.withResolvers<Awaited<ReturnType<typeof picture>>>();
		telling.point({ text: 'line 1', picture: () => slow.promise });
		await pause();
		telling.point({ text: 'line 2', picture: null });
		slow.resolve(await picture());
		await pause();
		expect(texts()).toEqual(['line 2']);
	});

	it('is told when nothing holds any more, if it was told anything', async () => {
		telling.point({ text: 'line 1', picture: null });
		telling.point(null);
		await pause();
		expect(tell).not.toHaveBeenCalled();
		telling.point({ text: 'line 1', picture: null });
		await pause();
		telling.point(null);
		await pause();
		expect(texts()).toEqual(['line 1', 'The user points at nothing in the reader any more.']);
	});
});
