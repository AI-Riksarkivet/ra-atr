<script lang="ts">
	// The pictures that are on a volume's pages, cut out and side by side. Each leads to its place on its page, and a
	// person says here what it shows.
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { t } from '#lib/i18n.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import { PLATE } from '#lib/ui/plate.ts';
	import type { GalleryState } from './gallery-state.svelte.ts';
	import PictureTile from './PictureTile.svelte';
	import type { Cuts, VolumePicture } from './volume-pictures.ts';

	let {
		pictures,
		gallery,
		cuts,
		last,
	}: {
		/** In the order of the gallery. */
		pictures: readonly VolumePicture[];
		gallery: GalleryState;
		cuts: Cuts;
		/** The page that was open last: a person who comes back from it finds its pictures in view. */
		last: ImageDocument | undefined;
	} = $props();

	/** One that there is none of any more asks for nothing. */
	const asked = $derived(
		gallery.pictureKinds.filter((kind) => pictures.some((picture) => picture.kind === kind)),
	);
	const shown = $derived(
		asked.length > 0 ? pictures.filter(({ kind }) => asked.includes(kind)) : pictures,
	);
	const lastOne = $derived(shown.find(({ page }) => page.id === last?.id)?.id);

	const near = new Near();
</script>

{#if pictures.length === 0}
	<Empty.Root class={[PLATE, 'mt-12']}>
		<Empty.Header>
			<Empty.Title>{t('pictures.none')}</Empty.Title>
			<Empty.Description>{t('pictures.none.why')}</Empty.Description>
		</Empty.Header>
		<Empty.Content>
			<Button variant="secondary" size="sm" onclick={() => (gallery.shows = 'pages')}
				>{t('gallery.pages')}</Button
			>
		</Empty.Content>
	</Empty.Root>
{:else}
	<ul
		class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3 px-3 py-3"
		aria-label={t('gallery.pictures')}
		data-pictures
	>
		{#each shown as picture (picture.id)}
			<li class="min-h-64 min-w-0" data-scan={picture.id} {@attach near.row}>
				{#if near.isHere(picture.id)}
					<PictureTile {picture} {cuts} last={picture.id === lastOne} />
				{/if}
			</li>
		{/each}
	</ul>
{/if}
