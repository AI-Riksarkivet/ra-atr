<script lang="ts">
	// The pictures that are on a volume's pages, cut out and side by side. Each leads to its place on its page, and a
	// person says here what it shows.
	import { tick } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { Spinner } from '@ui-kit/core/spinner';
	import { PICTURE_MEANING_FILES, PICTURE_MEANING_SIZE } from '@ra-atr/reading';
	import { megabytes } from '#lib/amounts.ts';
	import { pictureServer } from '#lib/engine/picture-server.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import { PLATE } from '#lib/ui/plate.ts';
	import type { GalleryState } from './gallery-state.svelte.ts';
	import { pictureLikeness as likeness } from './picture-likeness.svelte.ts';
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
	const sorted = $derived(likeness.sorted(pictures));
	const shown = $derived(
		asked.length > 0 ? sorted.filter(({ kind }) => asked.includes(kind)) : sorted,
	);
	const lastOne = $derived(shown.find(({ page }) => page.id === last?.id)?.id);

	const near = new Near();

	/** The one whose like are wanted. */
	const like = $derived(likeness.askedAmong(pictures));
	const how = $derived.by(() => {
		const { looking } = likeness;
		if (!looking) return '';
		if ('percent' in looking) return t('pictures.fetching', { n: looking.percent });
		const done = t('pictures.looking', { n: looking.done, of: looking.of });
		return looking.left ? `${done}, ${looking.left}` : done;
	});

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
	async function find(picture: VolumePicture): Promise<void> {
		await likeness.find(picture, pictures, (each) => cuts.of(each));
		if (!likeness.isSorted) return;
		await tick();
		list?.scrollIntoView({ block: 'start' });
	}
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
	{#if like && likeness.hasNews}
		<!-- It stays in sight while the pictures are scrolled, and covers none: they begin below it. -->
		<div
			class="bg-card border-border sticky top-0 z-10 mx-3 mt-3 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border px-3 py-1 text-sm"
			data-like
		>
			{#if likeness.looking}<Spinner size="sm" label="" aria-hidden="true" />{/if}
			<span class="min-w-0 flex-1" role="status">
				{#if likeness.looking}{how}
				{:else if likeness.failed}
					<span class="text-destructive-ink"
						>{pictureServer.trouble
							? t('pictures.like.serverFailed')
							: t('pictures.suggest.failed')}</span
					>
				{:else if likeness.isUnseen}
					<span class="text-destructive-ink">{t('pictures.like.unseen')}</span>
				{:else}{t('pictures.like.sorted', { n: numberOf(like.page) })}{/if}
			</span>
			{#if likeness.looking}
				<Button variant="secondary" size="sm" onclick={() => likeness.stop()}
					>{t('read.stop')}</Button
				>
			{:else}
				<Button variant="secondary" size="sm" onclick={() => likeness.clear()}
					>{t('pictures.like.clear')}</Button
				>
			{/if}
		</div>
	{/if}
	<ul
		bind:this={list}
		class="grid scroll-mt-16 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3 px-3 py-3"
		aria-label={t('gallery.pictures')}
		data-pictures
	>
		{#each shown as picture (picture.id)}
			<li class="min-h-64 min-w-0" data-scan={picture.id} {@attach near.row}>
				{#if near.isHere(picture.id)}
					<PictureTile
						{picture}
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
{/if}
