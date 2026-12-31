// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Block } from '@ra-atr/reading';
import type { PassedOverAnswer, PassedOverAsk } from '../../worker-passed-over.ts';
import { gainOf, leftOut, sideForAgain, withPart, type Answer } from './again.ts';

const asked = vi.fn<(ask: PassedOverAsk) => PassedOverAnswer | null | Error>();
vi.stubGlobal(
	'Worker',
	class extends EventTarget {
		postMessage(ask: PassedOverAsk) {
			const data = asked(ask);
			this.dispatchEvent(
				data instanceof Error ? new Event('error') : new MessageEvent('message', { data }),
			);
		}
		terminate() {}
	},
);
afterEach(() => void asked.mockReset());

/** An answer of these words; `sure`: the mean of what the model says of each piece of it. */
type Seen = Parameters<typeof sideForAgain>[0];
const answerOf = (text: string, { sure = -0.05, finish = 'stop' as Answer['finish'] } = {}): Seen => ({
	finish,
	logProbs: [sure, sure],
	words: text.split(' ').map((text) => ({ text, block: 0, line: 0, certainty: 0.9, box: [10, 20, 60, 40] })),
	page: { width: 2000, height: 3000, readWidth: 2000, contentSize: [2048, 1365] },
});

const blocksOf = (cls: string, ...lines: string[]): Block[] => [
	{ cls, box: [0, 0, 1, 1], isOpen: false, lines },
];

describe('what of a page was passed over', () => {
	const part = { part: { x: 0, y: 0, w: 0.2, h: 0.2 }, sheet: new Blob() };
	const left = (answer: Seen, cls = 'Text', said: PassedOverAnswer | null | Error = { share: 0.2, parts: [part] }) => {
		asked.mockReturnValue(said);
		return leftOut(new Blob(), answer, blocksOf(cls, 'Kära Syster'));
	};

	it('is looked for where no word stands, by the place of each word and of the lines', async () => {
		expect(await left(answerOf('Kära Syster'))).toEqual({ share: 0.2, parts: [part] });
		const { words, lines } = asked.mock.lastCall![0];
		expect(words[0]).toEqual({ x: 10, y: 20, w: 50, h: 20 });
		expect(lines).toEqual([
			{ text: 'Kära Syster', x: 0.005, y: 1 / 150, w: expect.closeTo(0.025), h: expect.closeTo(1 / 150) },
		]);
	});

	it('has no parts beside a table, and is not known where the picture cannot be read', async () => {
		expect(await left(answerOf('Kära'), 'Table')).toEqual({ share: 0.2, parts: [] });
		for (const said of [null, new Error('no')])
			expect(await left(answerOf('Kära'), 'Text', said)).toBeUndefined();
	});

	it('is not asked after an answer that is unsure or cut off', async () => {
		for (const answer of [answerOf('Kära', { sure: -0.4 }), answerOf('Kära', { finish: 'length' })])
			expect(await left(answer)).toBeUndefined();
		expect(asked).not.toHaveBeenCalled();
	});

	it('has the page read once more from a twentieth of its height, at three quarters of what the model saw', () => {
		const side = (share: number | null) => sideForAgain(answerOf('Kära'), { share, parts: [] });
		expect([side(0.2), side(0.04), side(null)]).toEqual([1536, undefined, undefined]);
	});
});

describe('what was read of a part', () => {
	const text = 'Denna man reste till Stockholm om våren';
	const page = { blocks: blocksOf('Text', 'Kära'), words: [] };
	const size = { width: 2000, height: 3000 };
	const part = { x: 0, y: 0, w: 0.2, h: 0.2 };
	const withAnswer = (answer: Answer, cls = 'Text') =>
		withPart(page, part, answer, blocksOf(cls, text), { size })?.gained;

	it('is put into the page, unless the model is unsure of it, did not end it or took it for a table', () => {
		expect(withAnswer(answerOf(text))).toBe(7);
		expect(withAnswer(answerOf(text), 'Table')).toBeUndefined();
		expect(withAnswer(answerOf(text, { sure: -0.4 }))).toBeUndefined();
		expect(withAnswer(answerOf(text, { finish: 'length' }))).toBeUndefined();
	});
});

describe('which answer is taken', () => {
	const first = answerOf('ett två tre fyra fem');

	it('is the second where it has the text of the first and more', () => {
		expect(gainOf(first, answerOf('noll Ett två tre fyra fem sex sju åtta nio'))).toBe(5);
	});

	it('is the first where the second has little more, another text, is a loop or was cut off', () => {
		const more = 'ett två tre fyra fem sex sju åtta nio tio';
		expect(gainOf(first, answerOf('ett två tre fyra fem sex'))).toBe(0);
		expect(gainOf(first, answerOf('här '.repeat(20).trim()))).toBe(0);
		expect(gainOf(first, answerOf(more, { sure: -0.2 }))).toBe(0);
		expect(gainOf(first, answerOf(more, { finish: 'length' }))).toBe(0);
	});
});
