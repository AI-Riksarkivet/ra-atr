/** A list of what the pictures are that comes after them, for the volume that a person looks at. */
import { toast } from '@ui-kit/core/toast';
import { listOf, partOf } from '#lib/amounts.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { whatPicturesAre } from './picture-lists.ts';

/** The pages under the names of the files that they are in: the name of a PDF counts for all of its pages. */
const inFiles = ({ pages, documents = [] }: Volume): { name: string; page: ImageDocument }[] =>
	pages.map((page) => {
		const isInOne = documents.some(
			({ first, pages: n }) => first <= page.pageNumber && page.pageNumber < first + n,
		);
		return { name: isInOne ? page.name.replace(/-\d+\.jpg$/, '') : page.name, page };
	});

/**
 * Have the lists say what the volume's pages are, in the place of what one has said before. A notice tells of how many
 * they do, and takes it back. Returns the lists that say nothing of any of them.
 */
export async function describeOpen(volume: Volume, lists: readonly AnyFile[]): Promise<AnyFile[]> {
	const { abouts, others } = await whatPicturesAre(lists, inFiles(volume), undefined);
	const before = [...abouts.keys()].map(({ page }) => ({ page, about: page.about }));
	const describe = (each: typeof before) => {
		for (const { page, about } of each) {
			page.about = about;
			library.keep(page);
		}
	};
	describe([...abouts].map(([{ page }, about]) => ({ page, about })));
	if (before.length > 0) {
		const names = listOf(lists.filter((file) => !others.includes(file)).map(({ name }) => name));
		const pages = partOf('pages', before.length, volume.pages.length);
		toast(t('list.taken', { names, pages }), {
			duration: 10_000,
			action: { label: t('undo'), onClick: () => describe(before) },
		});
	}
	return others;
}
