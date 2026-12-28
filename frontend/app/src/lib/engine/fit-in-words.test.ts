// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import { browserEngine, type BrowserEngineId } from './engines.ts';
import {
	adviceOn,
	computerInWords,
	memoryInWords,
	paceInShort,
	paceInWords,
	verdictInWords,
} from './fit-in-words.ts';
import type { Computer } from './fit.ts';

const { isTauri, paceOf } = vi.hoisted(() => ({
	isTauri: vi.fn(() => false),
	paceOf: vi.fn((_: string, _on: string): number | null => null),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri }));
vi.mock('./pace.ts', () => ({ paceOf }));

const at = (userAgent: string) => vi.stubGlobal('navigator', { userAgent });
beforeEach(() => at('X11; Linux x86_64'));
afterEach(() => {
	vi.unstubAllGlobals();
	setLocale('en');
	isTauri.mockReturnValue(false);
	paceOf.mockReturnValue(null);
});

const computer = (its: Partial<Computer> = {}): Computer => ({
	graphics: { maker: 'NVIDIA', isBuiltIn: false },
	memory: 32,
	isPhone: false,
	...its,
});
const INTEL = { maker: 'Intel', isBuiltIn: true };

describe('how well a model goes with the computer', () => {
	it('is told with the maker of the card, where that is known', () => {
		expect(verdictInWords('card', computer())).toBe('Runs here, on the graphics card (NVIDIA)');
		const nameless = computer({ graphics: { maker: '', isBuiltIn: false } });
		expect(verdictInWords('card', nameless)).toBe('Runs here, on the graphics card');
		expect(verdictInWords('builtIn', computer({ graphics: INTEL }))).toContain('(Intel)');
	});

	it('is told with the memory that there is', () => {
		expect(verdictInWords('memory', computer({ memory: 8 }))).toContain('about 8 GB');
	});

	it('is told where it runs on the processor, and where it cannot run', () => {
		const without = computer({ graphics: 'noWebGpu', memory: null });
		expect(verdictInWords('processor', without)).toBe('Runs slowly here, on the processor');
		expect(verdictInWords('noWebGpu', without)).toBe('Needs a graphics card');
	});
});

describe('the computer itself', () => {
	it('is told with what it has', () => {
		expect(computerInWords('card', computer())).toContain('(NVIDIA)');
		expect(computerInWords('memory', computer({ memory: 8 }))).toContain('about 8 GB');
	});

	it.each(['noCard', 'noWebGpu', 'insecure'] as const)(
		'has the processor read where there is no card to use: %s',
		(graphics) => {
			expect(computerInWords(graphics, computer({ graphics }))).toContain('The processor reads');
		},
	);
});

describe('what to do about it', () => {
	it('is nothing where it runs as well as it can', () => {
		expect([adviceOn('card'), adviceOn('processor'), adviceOn('builtIn')]).toEqual([
			null,
			null,
			null,
		]);
	});

	it('is a setting of Windows, which gives a browser the slow one of two cards', () => {
		at('Windows NT 10.0; Win64');
		expect(adviceOn('builtIn')).toContain('High performance');
		expect(adviceOn('card')).toBeNull();
	});

	it('is another browser, and not where the app is no browser', () => {
		expect(adviceOn('noWebGpu')).toContain('The newest Chrome');
		expect(adviceOn('noCard')).toContain('graphics acceleration');
		isTauri.mockReturnValue(true);
		expect(adviceOn('noWebGpu')).toContain('the desktop app cannot');
		expect(adviceOn('noCard')).toContain('graphics acceleration');
	});
});

describe('the memory that a model takes', () => {
	const [reader, lines] = [browserEngine('page-reader')!, browserEngine('minicpm-ocr-htr')!];

	it('is that of the graphics card, from the least to the most', () => {
		const ofCard = 'GB of the graphics card’s memory.';
		expect(memoryInWords(reader, 'card')).toBe(`While it reads, it takes 3–5 ${ofCard}`);
		// As much on every card.
		expect(memoryInWords(lines, 'card')).toBe(`While it reads, it takes 4 ${ofCard}`);
	});

	it('is that of the computer where the graphics have none of their own', () => {
		expect(memoryInWords(reader, 'builtIn')).toBe('While it reads, it takes 4–6 GB of memory.');
		expect(memoryInWords(reader, 'processor')).toBe('While it reads, it takes 5 GB of memory.');
	});
});

describe('how long a page takes', () => {
	const said = (id: BrowserEngineId, its?: Partial<Computer>) =>
		paceInWords(browserEngine(id)!, computer(its));

	it('is told from what it has taken here', () => {
		paceOf.mockImplementation((id, on) => (id === 'page-reader' && on === 'card' ? 3400 : null));
		expect(said('page-reader')).toBe('A page has taken about 3 seconds here.');
		expect(said('print-reader')).toBeNull();
		// Which was on the card that is not found today.
		expect(said('page-reader', { graphics: 'noCard' })).toContain('2 minutes');
	});

	it('or else from what it takes on a processor, or on one with graphics built in', () => {
		expect(said('page-reader', { graphics: 'noCard' })).toBe(
			'A page takes about 2 minutes on an ordinary laptop.',
		);
		expect(said('swedish-lion-large-char')).toContain('about 5 minutes');
		expect(said('page-reader', { graphics: INTEL })).toBe('A page can take a minute.');
		// Nobody has measured these.
		expect(said('minicpm-ocr-htr', { graphics: INTEL })).toBeNull();
		expect(said('page-reader')).toBeNull();
	});

	it.each([
		[200, '1 second'],
		[1400, '1 second'],
		[9400, '9 seconds'],
		[12_400, '10 seconds'],
		[13_000, '15 seconds'],
		[57_400, '55 seconds'],
		[57_600, '1 minute'],
		[70_000, '1 minute'],
		[89_000, '1.5 minutes'],
		[110_000, '2 minutes'],
		[2.4 * 60_000, '2.5 minutes'],
		[3.4 * 60_000, '3 minutes'],
		[9.4 * 60_000, '9 minutes'],
		[13 * 60_000, '15 minutes'],
	])('is rounded as nobody needs it better: %i ms', (ms, words) => {
		paceOf.mockReturnValue(ms);
		expect(said('page-reader')).toBe(`A page has taken about ${words} here.`);
	});

	it('is short in a column of its own, also where nobody has measured it', () => {
		const short = (id: BrowserEngineId, its?: Partial<Computer>) =>
			paceInShort(browserEngine(id)!, computer(its));
		expect(short('page-reader')).toBe('seconds');
		expect(short('swedish-lion')).toBe('1.5 min');
		expect(short('page-reader', { graphics: 'noCard' })).toBe('2 min');
		expect(short('page-reader', { graphics: INTEL })).toBe('1 min');
		expect(short('minicpm-ocr-htr', { graphics: INTEL })).toBe('minutes');
		paceOf.mockReturnValue(3400);
		expect(short('page-reader')).toBe('3 sec');
	});

	it('is told in the language of the person', () => {
		setLocale('sv');
		paceOf.mockReturnValue(3000);
		expect(said('page-reader')).toBe('En sida har tagit cirka 3 sekunder här.');
	});
});
