import { flushSync } from 'svelte';
import { expect, it } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { library } from './library.svelte.ts';

const write = (page: ImageDocument, text: string): void => {
	const bbox = { x: 0, y: 0, w: 1, h: 1, confidence: 1 };
	const line = { id: 1, text, bbox, confidence: 1, complete: true };
	page.lines = [line];
	page.groups = [{ id: 'group-1', name: '', lineIds: [1], collapsed: false }];
};

it('who watches the text of a page hears of a new one when that is whole, not of each word', () => {
	const [page] = library.addArchive({ id: 'R1', title: '', pages: [{ number: 1 }] }).pages;
	const said: (string | null)[] = [];
	const stop = $effect.root(() => {
		$effect(() => void said.push(library.finished(page)?.lines[0]?.text ?? null));
	});
	const read = (...words: string[]): void => {
		library.hold(page);
		flushSync();
		for (const word of words) {
			write(page, word);
			flushSync();
		}
		library.release(page);
		flushSync();
	};
	flushSync();
	read('It', 'It is', 'It is whole');
	expect(said).toEqual([null, null, 'It is whole']);
	said.length = 0;
	read('Now', 'Now again');
	expect(said).toEqual(['It is whole', 'Now again']);
	stop();
	library.remove('R1');
});
