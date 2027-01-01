<script lang="ts">
	// A picture from a page: what it shows, which a person changes here, the words beside it, and the way to its place.
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { cardVariants } from '@ui-kit/core/card';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { toast } from '@ui-kit/core/toast';
	import { ChevronDown } from '@lucide/svelte';
	import { isShownAsPicture } from '@ra-atr/document';
	import { KindMark } from '@ra-atr/page-viewer/light';
	import { pagePath } from '#lib/addresses.ts';
	import { kindName } from '#lib/block-names.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library, titleOf } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import KindItems from './KindItems.svelte';
	import KindSuggestion from './KindSuggestion.svelte';
	import { look } from './look.svelte.ts';
	import { pictureSuggestions as suggestions } from './picture-suggestions.svelte.ts';
	import { canChangeLines } from './remove.ts';
	import { captionOf, type Cuts, type VolumePicture } from './volume-pictures.ts';

	let {
		picture,
		cuts,
		amongAll,
		last,
		isAsked,
		hasRoom,
		onlike,
		aboutLike,
	}: {
		picture: VolumePicture;
		cuts: Cuts;
		/** They are from several volumes: each says from which. */
		amongAll: boolean;
		last: boolean;
		/** The others are in the order of how like this one they are. */
		isAsked: boolean;
		/** Some of them have a suggestion, or may get one. */
		hasRoom: boolean;
		/** Unset where there is no other. */
		onlike?: () => void;
		aboutLike: string;
	} = $props();

	const { page, group, rect, kind } = $derived(picture);
	const number = $derived(numberOf(page));
	const volume = $derived(amongAll ? library.volume(page.volumeId) : undefined);
	const caption = $derived(captionOf(picture));
	const name = $derived(kindName(kind));
	const suggested = $derived(suggestions.of(picture));

	let src = $state<string>();
	let isMissing = $state(false);
	/** Another one only where it is another part of the scan: not with each change of the page's text. */
	const place = $derived(JSON.stringify([page.id, page.part, rect]));
	$effect(() => {
		void place;
		let address: string | undefined;
		let isGone = false;
		void untrack(() => cuts.of(picture)).then((cut) => {
			if (isGone) return;
			isMissing = !cut;
			if (cut) src = address = URL.createObjectURL(cut);
		});
		return () => {
			isGone = true;
			if (address) URL.revokeObjectURL(address);
		};
	});

	/** The page is opened in this window with the picture chosen. */
	function onclick(e: MouseEvent): void {
		if (e.ctrlKey || e.metaKey || e.shiftKey) return;
		look.led = { page: page.id, target: { group: group.id, line: null } };
	}

	function say(blockClass: string): void {
		const from = page;
		const isNew = edits.setKind(from, group, blockClass);
		// It is not among the pictures any more: nothing here would take that back.
		if (isNew && !isShownAsPicture(blockClass))
			toast(t('pictures.gone'), {
				action: { label: t('undo'), onClick: () => void edits.undo(from) },
			});
	}
</script>

<article
	class={[
		cardVariants({ interactive: true }),
		'relative flex h-full min-w-0 flex-col',
		last && 'border-muted-foreground',
		isAsked && 'border-primary',
	]}
	aria-label="{name}, {t('page.number', { n: number })}"
	data-picture={kind}
>
	<a
		href={resolve(pagePath(page))}
		class="focus-visible:ring-ring bg-muted flex h-44 items-center justify-center rounded-t-[inherit] p-2 outline-none focus-visible:ring-2 focus-visible:ring-inset"
		{...tip(t('pictures.open', { n: number }))}
		{onclick}
	>
		{#if src}
			<img {src} alt={caption || name} class="max-h-full max-w-full object-contain" />
		{:else if isMissing}
			<span class="text-muted-foreground text-center text-xs">{t('pictures.missing')}</span>
		{:else}
			<!-- Its room in its own shape, until it has been cut out. -->
			<span
				class="bg-background/60 max-h-full max-w-full"
				style:aspect-ratio="{rect.w} / {rect.h}"
				style:width={rect.w >= rect.h ? '100%' : undefined}
				style:height={rect.w < rect.h ? '100%' : undefined}
			></span>
		{/if}
	</a>
	<div class="flex min-w-0 flex-col gap-1 p-2">
		<div class="flex items-center justify-between gap-2">
			<DropdownMenu.Root>
				<DropdownMenu.Trigger disabled={!canChangeLines(page)}>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="secondary"
							size="sm"
							class="min-w-0 shrink"
							{...tip(t('block.kind'))}
							data-action="kind"
						>
							<KindMark {kind} areas={look.markLook.areas} /><span class="truncate">{name}</span
							><ChevronDown class="text-muted-foreground -mx-0.5" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start"><KindItems {group} onpick={say} /></DropdownMenu.Content
				>
			</DropdownMenu.Root>
			{#if onlike}
				<Button
					variant="secondary"
					size="sm"
					class="shrink-0"
					{...tip(aboutLike)}
					onclick={onlike}
					data-action="similar">{t('pictures.like')}</Button
				>
			{/if}
		</div>
		{#if volume}<p class="truncate text-xs font-medium">{titleOf(volume)}</p>{/if}
		<!-- Every card gets the room as soon as one of them needs it: none moves when a single one comes or is answered. -->
		{#if hasRoom}
			<div class="h-7">
				{#if suggested && canChangeLines(page)}
					<KindSuggestion
						kind={suggested}
						onanswer={(isRight) => (isRight ? say(suggested) : suggestions.refuse(picture))}
					/>
				{/if}
			</div>
		{/if}
		<p class="truncate text-xs" {...tip(caption)}>
			<span class="text-muted-foreground tabular-nums">{t('page.number', { n: number })}</span>
			{caption}
		</p>
	</div>
</article>
