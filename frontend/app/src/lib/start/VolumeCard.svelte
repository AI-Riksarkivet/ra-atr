<script lang="ts">
	// An open volume in the library: what it looks like, what it is called, and how much of it is read.
	import { SvelteSet } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { partSize } from '@ra-atr/document';
	import { Button } from '@ui-kit/core/button';
	import { cardVariants } from '@ui-kit/core/card';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { EllipsisVertical } from '@lucide/svelte';
	import { volumePath } from '#lib/addresses.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { faceOf } from '#lib/scans/pages.ts';
	import NoPicture from '#lib/scans/NoPicture.svelte';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import VolumeItems from '#lib/shell/VolumeItems.svelte';

	let { volume }: { volume: Volume } = $props();

	/** Of the pictures, in rem. */
	const HEIGHT = 9;

	const all = $derived(volume.pages.length);
	const face = $derived(faceOf(volume.pages, 4));
	const { read, partly, isAll } = $derived(reading.tallyOf(volume.pages));
	const about = $derived(
		[volume.reference, volume.date].filter(Boolean).join(' · ') ||
			new Date(volume.addedAt).toLocaleDateString(getLocale(), { dateStyle: 'medium' }),
	);
	/** The addresses that no picture came from. */
	const failed = new SvelteSet<string>();
</script>

<article class="group/card relative h-full min-w-0" data-volume={volume.id}>
	<a
		href={resolve(volumePath(volume.id))}
		class={cardVariants({ interactive: true, class: 'flex h-full flex-col' })}
	>
		<span class="bg-muted relative flex w-full gap-0.5 overflow-hidden" style:height="{HEIGHT}rem">
			{#each face as { id, part, thumbUrl } (id)}
				<span class="relative min-w-0 flex-1 overflow-hidden">
					{#if thumbUrl && part}
						{const ratio = $derived(partSize(part).width / partSize(part).height)}
						<!-- It fills the frame, and what is too much of it is cut off below or at both sides. -->
						<span
							class="relative left-1/2 block min-w-full -translate-x-1/2"
							style:width="{HEIGHT * ratio}rem"
							style:aspect-ratio={ratio}><PartPicture src={thumbUrl} {part} /></span
						>
					{:else if thumbUrl && failed.has(thumbUrl)}
						<NoPicture />
					{:else if thumbUrl}
						<img
							src={thumbUrl}
							alt=""
							draggable="false"
							loading="lazy"
							decoding="async"
							crossorigin="anonymous"
							class="size-full object-cover object-top"
							onerror={() => failed.add(thumbUrl)}
						/>
					{/if}
				</span>
			{/each}
		</span>
		<span class="flex min-w-0 flex-col gap-0.5 px-3 pt-2.5 pb-3">
			<span class="truncate text-base font-medium">{titleOf(volume)}</span>
			<span class="text-muted-foreground truncate font-mono text-xs">{about}</span>
			<span class="text-muted-foreground mt-2 flex h-4 items-center justify-between gap-3 text-xs">
				<span class="tabular-nums">{amountOf('pages', all)}</span>
				<span class="flex items-center gap-1.5 tabular-nums">
					<StatusMark
						tone={read === 0 ? 'neutral' : partly > 0 ? 'warning' : isAll ? 'success' : 'accent'}
						size="sm"
					/>
					{read === 0 ? t('page.status.unread') : amountOf('volumes.read', read)}
					{partly > 0 ? `· ${amountOf('volumes.partly', partly)}` : ''}
				</span>
			</span>
		</span>
	</a>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="secondary"
					size="icon-sm"
					class="absolute top-2 right-2 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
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
