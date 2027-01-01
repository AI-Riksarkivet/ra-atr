<script lang="ts">
	// Pictures cut out of their pages, side by side, and above them what they can be sorted by. Each leads to its place on
	// its page, and a person says here what it shows.
	import { tick } from 'svelte';
	import { PICTURE_MEANING_FILES, PICTURE_MEANING_SIZE } from '@ra-atr/reading';
	import { megabytes } from '#lib/amounts.ts';
	import { pictureServer } from '#lib/engine/picture-server.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import type { Brought, PictureLikeness } from './picture-likeness.svelte.ts';
	import GalleryLook from './GalleryLook.svelte';
	import { look } from './look.svelte.ts';
	import { pictureLayout } from './picture-layout.ts';
	import PictureSearch from './PictureSearch.svelte';
	import { pictureSuggestions as suggestions } from './picture-suggestions.svelte.ts';
	import PictureTile from './PictureTile.svelte';
	import type { Cuts, VolumePicture } from './volume-pictures.ts';

	let {
		pictures,
		kinds,
		cuts,
		likeness,
		last,
		amongAll = false,
		amount,
		onfind: onasked,
	}: {
		pictures: readonly VolumePicture[];
		/** Only these are shown; none is named: every kind. */
		kinds: readonly string[];
		cuts: Cuts;
		likeness: PictureLikeness;
		/** The page that was open last: a person who comes back from it finds its pictures in view. */
		last?: ImageDocument;
		/** They are from several volumes, and the words for them are written elsewhere. */
		amongAll?: boolean;
		/** How many there are, where that is not seen elsewhere. */
		amount?: string;
		/** Others are asked for by a picture, or by nothing any more. */
		onfind?: () => void;
	} = $props();

	/** One that there is none of any more asks for nothing. */
	const asked = $derived(kinds.filter((kind) => pictures.some((picture) => picture.kind === kind)));
	const sorted = $derived(likeness.sorted(pictures));
	const shown = $derived(
		asked.length > 0 ? sorted.filter(({ kind }) => asked.includes(kind)) : sorted,
	);
	const lastOne = $derived(shown.find(({ page }) => page.id === last?.id)?.id);

	const hasRoom = $derived(
		suggestions.looking !== null || pictures.some((picture) => suggestions.of(picture) !== null),
	);

	/** About as high as a card, for those that are far from the view: with a suggestion, and with the name of a volume. */
	const ROOM = [
		['min-h-[calc(var(--picture)+4.25rem)]', 'min-h-[calc(var(--picture)+5.5rem)]'],
		['min-h-[calc(var(--picture)+6.25rem)]', 'min-h-[calc(var(--picture)+7.5rem)]'],
	] as const;
	const near = new Near();

	let width = $state(0);
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
	const layout = $derived(pictureLayout(width / rem, look.pictureColumns));

	/** The one whose like are wanted. */
	const like = $derived(likeness.askedAmong(pictures));

	let isKept = $state(false);
	$effect(() => {
		// Once it has looked, it is here.
		if (likeness.looking) return;
		howMuchIsKept(Object.values(PICTURE_MEANING_FILES)).then(
			(amount) => (isKept = amount === 'all'),
			() => (isKept = false),
		);
	});
	const aboutLike = $derived(
		[
			t('pictures.like.about'),
			t(pictureServer.server ? 'pictures.like.there' : 'pictures.like.here'),
			!pictureServer.server &&
				!isKept &&
				t('pictures.suggest.size', { size: megabytes(PICTURE_MEANING_SIZE, getLocale()) }),
		]
			.filter(Boolean)
			.join(' '),
	);

	let list = $state<HTMLElement>();
	async function find(what: VolumePicture | Brought): Promise<void> {
		onasked?.();
		await likeness.find(what, pictures, (each) => cuts.of(each));
		if (!likeness.isSorted) return;
		await tick();
		list?.scrollIntoView({ block: 'start' });
	}
</script>

{#if pictures.length > 1}<PictureSearch
		{pictures}
		{likeness}
		{like}
		{amongAll}
		{amount}
		onfind={find}
		onclear={onasked}><GalleryLook
			ofPictures
			asked={look.pictureColumns}
			now={layout.columns}
			choices={layout.choices}
			onchoose={(columns) => (look.pictureColumns = columns)}
		/></PictureSearch>{/if}
<ul
	bind:this={list}
	bind:clientWidth={width}
	class="grid scroll-mt-16 gap-3 px-3 py-3"
	style:grid-template-columns="repeat({layout.columns}, minmax(0, 1fr))"
	style:--picture="max(11rem, min({layout.high}rem, 60vh))"
	aria-label={t('gallery.pictures')}
	data-pictures
>
	{#each shown as picture (picture.id)}
		<li
			class={['min-w-0', ROOM[hasRoom ? 1 : 0][amongAll ? 1 : 0]]}
			data-scan={picture.id}
			{@attach near.row}
		>
			{#if near.isHere(picture.id)}
				<PictureTile
					{picture}
					{amongAll}
					{hasRoom}
					{cuts}
					last={picture.id === lastOne}
					isAsked={picture.id === like?.id && likeness.isSorted}
					onlike={pictures.length > 1 ? () => void find(picture) : undefined}
					{aboutLike}
				/>
			{/if}
		</li>
	{/each}
</ul>
