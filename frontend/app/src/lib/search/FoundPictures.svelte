<script lang="ts">
	// The pictures of all volumes that are searched. Those that fit the words in the field best come first.
	import { onDestroy, untrack } from 'svelte';
	import * as Empty from '@ui-kit/core/empty';
	import { t } from '#lib/i18n.svelte.ts';
	import { PLATE } from '#lib/ui/plate.ts';
	import { PictureLikeness } from '#lib/workspace/picture-likeness.svelte.ts';
	import PictureGrid from '#lib/workspace/PictureGrid.svelte';
	import { Cuts, type VolumePicture } from '#lib/workspace/volume-pictures.ts';
	import { find, TYPED } from './find.svelte.ts';

	let { pictures, amount }: { pictures: readonly VolumePicture[]; amount: string } = $props();

	const cuts = new Cuts();
	// Not the one of a volume's own pictures: what is asked for here sorts nothing there.
	const likeness = new PictureLikeness();
	onDestroy(() => likeness.stop());

	$effect(() => {
		const wanted = find.query.trim() || find.picture;
		const among = pictures;
		if (!wanted) {
			// What is like one of them goes on.
			untrack(() => likeness.broughtTo(among) !== null && likeness.clear());
			return;
		}
		if (among.length < 2) return;
		const timer = setTimeout(
			() => void likeness.find(wanted, among, (each) => cuts.of(each)),
			typeof wanted === 'string' ? TYPED : 0,
		);
		return () => clearTimeout(timer);
	});
	function forget(): void {
		find.query = '';
		find.picture = null;
	}
</script>

<div class="min-w-0 flex-1 overflow-y-auto" data-found-pictures>
	{#if pictures.length === 0}
		<Empty.Root class={[PLATE, 'mt-12']}>
			<Empty.Header>
				<Empty.Title>{t('search.pictures.none')}</Empty.Title>
				<Empty.Description>{t('pictures.none.why')}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<PictureGrid
			{pictures}
			kinds={find.pictureKinds}
			{cuts}
			{likeness}
			amongAll
			{amount}
			onfind={forget}
		/>
	{/if}
</div>
