<script lang="ts">
	// An open volume on the start page: what it looks like, what it is called, and how much of it is read. The one that the
	// person was in last shows the page that they were at, and leads back to it.
	import { resolve } from '$app/paths';
	import { Button, buttonVariants } from '@ui-kit/core/button';
	import { cardVariants } from '@ui-kit/core/card';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { ArrowRight, EllipsisVertical } from '@lucide/svelte';
	import { pagePath, volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { COMES_CLOSER } from './comes-closer.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { byScan, faceOf } from '#lib/scans/pages.ts';
	import VolumeItems from '#lib/shell/VolumeItems.svelte';
	import { unsureOn } from '#lib/workspace/text-filter.ts';
	import PageFace from './PageFace.svelte';

	let { volume, isLast = false }: { volume: Volume; isLast?: boolean } = $props();

	const id = $props.id();
	const all = $derived(volume.pages.length);
	/** Where the person was in it. Of a single page there is nothing to say but that. */
	const place = $derived(isLast ? opened.lastOf(volume) : undefined);
	const face = $derived(place ? [place] : faceOf(volume.pages, 2));
	const { read, partly, isAll } = $derived(reading.tallyOf(volume.pages));
	const unsure = $derived(place ? unsureOn(place) : 0);
	const scans = $derived(byScan(volume.pages).length);
	/** Pages are numbered by their scans: where some were cut in two, the person is told of both numbers. */
	const about = $derived(
		[
			[volume.reference, volume.date].filter(Boolean).join(' · ') ||
				new Date(volume.addedAt).toLocaleDateString(getLocale(), { dateStyle: 'medium' }),
			scans < all && amountOf('scans', scans),
		]
			.filter(Boolean)
			.join(' · '),
	);
</script>

{#snippet picture()}
	<span class={['flex h-full gap-0.5', COMES_CLOSER]}>
		{#each face as page (page.id)}<PageFace {page} sharp={isLast} />{/each}
	</span>
{/snippet}

<article
	class={cardVariants({
		interactive: true,
		class:
			'group/card has-[h3>a:focus-visible]:ring-ring has-[h3>a:focus-visible]:ring-offset-background relative flex h-full flex-col has-[h3>a:focus-visible]:ring-2 has-[h3>a:focus-visible]:ring-offset-2',
	})}
	data-volume={volume.id}
>
	{#if isLast}
		<a
			href={resolve(place ? pagePath(place) : volumePath(volume.id))}
			class="group/on relative z-1 block h-40 overflow-hidden outline-none"
			aria-describedby="{id}-title {id}-place"
			data-action="go-on"
		>
			{@render picture()}
			<span
				class={buttonVariants({
					class:
						'group-hover/on:bg-primary-hover group-focus-visible/on:ring-ring group-focus-visible/on:ring-offset-background absolute bottom-3 left-3 group-focus-visible/on:ring-2 group-focus-visible/on:ring-offset-2',
				})}>{t('volumes.goOn')}<ArrowRight data-icon="inline-end" aria-hidden="true" /></span
			>
		</a>
	{:else}
		<div class="h-40 overflow-hidden">{@render picture()}</div>
	{/if}
	<div class="flex min-w-0 flex-col gap-1 px-3 pt-2.5 pb-3">
		<h3 id="{id}-title" class="truncate text-base font-medium">
			<a href={resolve(volumePath(volume.id))} class="outline-none after:absolute after:inset-0"
				>{titleOf(volume)}</a
			>
		</h3>
		<p
			id="{id}-place"
			class="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap tabular-nums"
		>
			{place && all > 1
				? t('volumes.at', { n: place.pageNumber, total: scans })
				: amountOf('pages', all)}
			{unsure > 0 ? `· ${amountOf('volumes.unsure', unsure)}` : ''}
			<StatusMark
				tone={read === 0 ? 'neutral' : partly > 0 ? 'warning' : isAll ? 'success' : 'accent'}
				size="sm"
				class="ml-1"
			/>
			{read === 0
				? amountOf('volumes.none.read', all)
				: isAll
					? amountOf('volumes.all.read', all)
					: amountOf('volumes.read', read)}
			{partly > 0 ? `· ${amountOf('volumes.partly', partly)}` : ''}
		</p>
		<p class="text-muted-foreground truncate text-xs tabular-nums">{about}</p>
	</div>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-sm"
					class="bg-card text-foreground hover:bg-accent aria-expanded:bg-accent absolute top-2 right-2 z-1 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
					aria-label={t('volume.menu', { name: titleOf(volume) })}
				>
					<EllipsisVertical />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-44">
			<VolumeItems {volume} />
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</article>
