/** From page to page through what a model suggests to tag in a volume. */
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { PageTarget } from '@ra-atr/page-viewer';
import { pagePath } from '#lib/addresses.ts';
import type { Suggested } from '#lib/tagger/suggestions.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { look } from './look.svelte.ts';

/** The next page with suggestions after this one; after the volume's last page comes its first. */
export function nextWith(
	left: ReadonlyMap<ImageDocument, unknown>,
	pages: readonly ImageDocument[],
	page?: ImageDocument,
): ImageDocument | undefined {
	const at = page ? pages.indexOf(page) : -1;
	return [...pages.slice(at + 1), ...pages.slice(0, Math.max(0, at))].find((each) =>
		left.has(each),
	);
}

/** Opens a page with its tags, and the first suggestion on it chosen. `replace`: in place of the page that is open. */
export async function openSuggested(
	page: ImageDocument,
	[first]: readonly Suggested[],
	replace: boolean,
): Promise<void> {
	const group = page.groups.find(({ lineIds }) => first && lineIds.includes(first.line))?.id;
	if (first && group) {
		const { line, tag } = first;
		const target: PageTarget = { group, line, word: { line, word: tag.from } };
		look.led = { page: page.id, target };
	}
	look.tagsOpen = true;
	await goto(resolve(pagePath(page)), { replace });
}
