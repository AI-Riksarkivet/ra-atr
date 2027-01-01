import { beforeEach, expect, it, vi } from 'vitest';
import { edits } from '#lib/library/edits.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { PictureAnswer, PictureAsk } from './picture-look.svelte.ts';
import { PictureSuggestions } from './picture-suggestions.svelte.ts';
import type { VolumePicture } from './volume-pictures.ts';

const rect = { x: 0, y: 0, w: 10, h: 10 };
const pictureOn = (id: string, kind = 'picture', kindByHand?: true): VolumePicture => {
	const page = { id } as ImageDocument;
	const group = { id: 'g', kindByHand } as VolumePicture['group'];
	return { id: `${id}/g`, page, group, rect, kind };
};
const cut = vi.fn(({ id }: VolumePicture) => Promise.resolve<Blob | null>(new Blob([id])));

/** Says these kinds, one after the other. */
class Stand {
	onmessage: ((e: { data: PictureAnswer<string | null> }) => void) | null = null;
	onerror: (() => void) | null = null;
	terminate = vi.fn();
	asked = 0;
	constructor(readonly kinds: readonly (string | null)[]) {}
	postMessage({ id }: PictureAsk): void {
		const kind = this.kinds[this.asked++];
		if (kind !== undefined) queueMicrotask(() => this.onmessage?.({ data: { id, said: kind } }));
	}
}
const withKinds = (...kinds: (string | null)[]) => {
	const worker = new Stand(kinds);
	return { worker, all: new PictureSuggestions(() => worker as unknown as Worker) };
};

beforeEach(() => void vi.restoreAllMocks());

it('suggests only for a picture of which nobody has said what it shows', async () => {
	const open = pictureOn('v/1');
	const pictures = [open, pictureOn('v/2', 'seal'), pictureOn('v/3', 'picture', true)];
	const { worker, all } = withKinds('Seal');
	expect(all.left(pictures)).toEqual([open]);
	await all.look(pictures, cut);
	expect(pictures.map((picture) => all.of(picture))).toEqual(['Seal', null, null]);
	expect(all.left(pictures)).toEqual([]);
	expect(all.looking).toBeNull();
	expect(worker.terminate).toHaveBeenCalledOnce();
});

it('has nothing to say where it was not sure, or after a no', async () => {
	const pictures = [pictureOn('v/1'), pictureOn('v/2')];
	const { all } = withKinds(null, 'Map');
	await all.look(pictures, cut);
	expect(all.of(pictures[0]!)).toBeNull();
	all.refuse(pictures[1]!);
	expect(all.of(pictures[1]!)).toBeNull();
	expect(all.left(pictures)).toEqual([]);
});

it('asks again about one whose scan could not be had', async () => {
	const pictures = [pictureOn('v/1'), pictureOn('v/2')];
	const { all } = withKinds('Stamp');
	await all.look(pictures, ({ id }) => Promise.resolve(id === 'v/1/g' ? null : new Blob(['x'])));
	expect(all.left(pictures)).toEqual([pictures[0]]);
	expect(all.of(pictures[1]!)).toBe('Stamp');
});

it('keeps what it has said when it is stopped, and can go on', async () => {
	const pictures = [pictureOn('v/1'), pictureOn('v/2')];
	const { worker, all } = withKinds('Seal');
	const looking = all.look(pictures, cut);
	await vi.waitFor(() => expect(worker.asked).toBe(2));
	expect(all.looking).toEqual({ done: 1, of: 2, left: null });
	all.stop();
	await looking;
	expect(all.of(pictures[0]!)).toBe('Seal');
	expect(all.left(pictures)).toEqual([pictures[1]]);
	expect(all.failed).toBe(false);
});

it('says so when the model cannot be had', async () => {
	const { worker, all } = withKinds();
	const looking = all.look([pictureOn('v/1')], cut);
	worker.onmessage?.({ data: { failed: true } });
	await looking;
	expect([all.failed, all.looking]).toEqual([true, null]);
});

it('takes all suggestions of a page as one change', async () => {
	const setKinds = vi.spyOn(edits, 'setKinds').mockReturnValue();
	const pictures = [pictureOn('v/1'), pictureOn('v/2'), pictureOn('v/3')];
	const { all } = withKinds('Seal', null, 'Map');
	await all.look(pictures, cut);
	all.accept('v', pictures);
	expect(setKinds).toHaveBeenCalledWith(
		'v',
		new Map([
			[pictures[0]!.page, [{ group: 'g', blockClass: 'Seal' }]],
			[pictures[2]!.page, [{ group: 'g', blockClass: 'Map' }]],
		]),
	);
});
