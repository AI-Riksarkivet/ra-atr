/** A page's picture where its small copy is too coarse: one that is sharp as large as it is drawn. */
import { untrack } from 'svelte';
import { partSize } from '@ra-atr/document';
import { library } from '#lib/library/library.svelte.ts';
import { copyFor } from '#lib/library/pictures.ts';
import type { ImageDocument } from '#lib/types.ts';

/** Have it here before it takes the place of the small one, which would go away until then. */
async function isDrawable(src: string): Promise<boolean> {
	const picture = new Image();
	picture.crossOrigin = 'anonymous';
	picture.src = src;
	return picture.decode().then(
		() => true,
		() => false,
	);
}

/**
 * The address of a larger copy of the page's scan, where the page is drawn `high` pixels high: null until there is one,
 * and where the small copy will do. It is let go of with the component that asks for it.
 */
export function sharperCopy(of: () => { page: ImageDocument; high: number }): {
	readonly src: string | null;
} {
	/** How high a copy of the scan has to be to look sharp there; null: its small picture will do. */
	const wanted = $derived.by(() => {
		const { page, high } = of();
		const { part } = page;
		return copyFor(high * devicePixelRatio * (part ? part.scan.height / partSize(part).height : 1));
	});
	/** The last one that came, which stays until one of another size is there; and whose it is. */
	let last = $state.raw<{ page: ImageDocument; src: string } | null>(null);
	$effect(() => {
		const { page } = of();
		if (wanted === null) {
			last = null;
			return;
		}
		const given = new AbortController();
		const copy = untrack(() => library.largerPicture(page, wanted, given.signal));
		void copy.then(async (its) => {
			if (!its || !(await isDrawable(its.src)) || given.signal.aborted) return;
			last = { page, src: its.src };
		});
		return () => {
			given.abort();
			void copy.then((its) => its?.free());
		};
	});
	return {
		get src() {
			return last?.page === of().page ? last.src : null;
		},
	};
}
