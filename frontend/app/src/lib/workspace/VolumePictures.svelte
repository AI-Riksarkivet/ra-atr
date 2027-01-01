<script lang="ts">
	// The pictures that are on a volume's pages, in the order of the gallery.
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { t } from '#lib/i18n.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { PLATE } from '#lib/ui/plate.ts';
	import type { GalleryState } from './gallery-state.svelte.ts';
	import { pictureLikeness } from './picture-likeness.svelte.ts';
	import PictureGrid from './PictureGrid.svelte';
	import type { Cuts, VolumePicture } from './volume-pictures.ts';

	let {
		pictures,
		gallery,
		cuts,
		last,
	}: {
		pictures: readonly VolumePicture[];
		gallery: GalleryState;
		cuts: Cuts;
		last: ImageDocument | undefined;
	} = $props();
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
	<PictureGrid {pictures} kinds={gallery.pictureKinds} {cuts} likeness={pictureLikeness} {last} />
{/if}
