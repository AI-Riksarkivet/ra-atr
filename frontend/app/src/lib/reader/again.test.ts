// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PassedOverAnswer, PassedOverAsk } from '../../worker-passed-over.ts';
import { gainOf, sideForAgain, type Answer } from './again.ts';

const asked = vi.fn<(ask: PassedOverAsk) => PassedOverAnswer | Error>();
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
type Seen = Parameters<typeof sideForAgain>[1];
const answerOf = (text: string, { sure = -0.05, finish = 'stop' as Answer['finish'] } = {}): Seen => ({
	finish,
	logProbs: [sure, sure],
	words: text.split(' ').map((text) => ({ text, block: 0, line: 0, certainty: 0.9, box: [10, 20, 60, 40] })),
	page: { width: 2000, height: 3000, readWidth: 2000, contentSize: [2048, 1365] },
});

describe('whether a page is read once more', () => {
	const sideAfter = (answer: Seen, share: PassedOverAnswer | Error = 0.2) => {
		asked.mockReturnValue(share);
		return sideForAgain(new Blob(), answer);
	};

	it('is, at three quarters of what the model saw, where writing has no word', async () => {
		expect(await sideAfter(answerOf('Kära Syster'))).toBe(1536);
		expect(asked.mock.lastCall![0].words[0]).toEqual({ x: 10, y: 20, w: 50, h: 20 });
	});

	it('is not where all has words, nor where that cannot be told', async () => {
		for (const share of [0.04, null, new Error('no')])
			expect(await sideAfter(answerOf('Kära Syster'), share)).toBeUndefined();
	});

	it('is not after an answer that is unsure or cut off, or of a page that was made smaller', async () => {
		const smaller = answerOf('Kära');
		smaller.page.readWidth = 1000;
		const poor = [answerOf('Kära', { sure: -0.4 }), answerOf('Kära', { finish: 'length' }), smaller];
		for (const answer of poor) expect(await sideAfter(answer)).toBeUndefined();
		expect(asked).not.toHaveBeenCalled();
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
