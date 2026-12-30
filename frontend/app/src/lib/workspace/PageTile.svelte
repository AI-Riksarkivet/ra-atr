<script lang="ts">
	// A page in the gallery: its picture with the regions that were found on it, and what has become of it. While
	// something is searched for, the places where that was found, too. How high each part is, the gallery says.
	import type { Attachment } from 'svelte/attachments';
	import { resolve } from '$app/paths';
	import { cardVariants } from '@ui-kit/core/card';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { cn } from '@ui-kit/core/utils';
	import { TriangleAlert } from '@lucide/svelte';
	import type { FoundLine } from '@ra-atr/document';
	import { pagePath } from '#lib/addresses.ts';
	import { isLeftOut } from '#lib/engine/outcome.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { GALLERY_KEYS, keyOf } from '#lib/keys.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import SideMark from '#lib/scans/SideMark.svelte';
	import type { ImageDocument } from '#lib/types.ts';
	import MarkedText from '#lib/ui/MarkedText.svelte';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { lightsUp } from '#lib/ui/answer.svelte.ts';
	import PageMark from './PageMark.svelte';
	import CardTags from './CardTags.svelte';
	import PagePicture from './PagePicture.svelte';
	import { look } from './look.svelte.ts';
	import type { Named } from './page-facts.svelte.ts';

	let {
		page,
		joined,
		share,
		high,
		certainty,
		figure,
		tags,
		doubt,
		finds,
		found,
		query,
		nameId,
		last,
		tabindex,
		picked,
		picking,
		onpick,
	}: {
		page: ImageDocument;
		/** The other page of its opening stands beside it, and the scan's number between them. */
		joined: boolean;
		/** What the picture may have of its room's width. */
		share: number;
		/** How high it is, in pixels, while it can be seen; else 0. */
		high: number;
		/** How sure the model was of its words, in percent; null where it does not say. */
		certainty: number | null;
		/** What the pages are sorted by, of this one: it stands in the place of how sure the model was. */
		figure: { n: number; said: string } | null;
		/** What it names, by the kind of tag. */
		tags: ReadonlyMap<string, Named>;
		/** Why a table on it is to be checked; null for none. */
		doubt: string | null;
		/** What is searched for was found in a text, of this page or of another. */
		finds: boolean;
		/** The lines of this page that it stands in. */
		found: readonly FoundLine[];
		/** What is searched for; '' for nothing. */
		query: string;
		/** Of the element with its scan's name, where that has one. */
		nameId: string | undefined;
		/** It was open last, or the other page of its scan: a person who comes back finds it in view. */
		last: boolean;
		/** Of what can be pressed on it. */
		tabindex: 0 | -1;
		picked: boolean;
		/** Pages are being picked: a click picks this one too, instead of opening it. */
		picking: boolean;
		/** `row`: and all from the last picked one to here. */
		onpick: (row: boolean) => void;
	} = $props();

	const side = $derived(page.part?.side);
	const isRight = $derived(joined && side === 'right');
	const isLeft = $derived(joined && !isRight);
	const status = $derived(reading.statusOf(page));
	const number = $derived(numberOf(page));
	/** Several lines may have only their block's place: it is marked once. */
	const marked = $derived([...new Set(found.flatMap(({ places }) => places))]);
	/** Half of the scan's number between the two pages, and a little more. */
	const beside = $derived(`calc(${String(page.pageNumber).length / 2}ch + 0.5rem)`);

	const intoView: Attachment = (tile) => bringIntoView(tile, 'center');

	function onclick(e: MouseEvent): void {
		if (picking || e.shiftKey) {
			e.preventDefault();
			onpick(e.shiftKey);
			return;
		}
		// What was found here is found on the page too.
		look.sought = found.length > 0 ? { page: page.id, words: query } : null;
	}
</script>

<article
	class={cn(
		cardVariants({ interactive: true, selected: picked }),
		'relative row-span-full grid min-w-0 grid-rows-subgrid',
		isRight ? 'col-start-2 -ml-px' : 'col-start-1',
		last && 'border-muted-foreground z-1',
		picked && 'border-primary z-1',
		// The number and the name of the scan go over the fold: neither half draws a line there, also when it is picked or
		// has the keyboard.
		isRight && 'rounded-l-none border-l-transparent hover:border-l-transparent',
		isLeft && 'rounded-r-none border-r-transparent hover:border-r-transparent',
		picked &&
			isRight &&
			'shadow-[1px_0_var(--primary),0_-1px_var(--primary),0_1px_var(--primary)] ring-0',
		picked &&
			isLeft &&
			'shadow-[-1px_0_var(--primary),0_-1px_var(--primary),0_1px_var(--primary)] ring-0',
	)}
	aria-label={t('page.number', { n: number })}
	data-tile={page.id.slice(page.volumeId.length + 1)}
	{@attach last && intoView}
	{@attach lightsUp(() => (reading.statusOf(page) === 'read' ? 'read' : false))}
>
	<a
		href={resolve(pagePath(page))}
		class={[
			'after:ring-ring row-span-full grid min-w-0 grid-rows-subgrid rounded-[inherit] outline-none after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-inset focus-visible:after:ring-2',
			isLeft && 'after:-right-1',
			isRight && 'after:-left-1',
		]}
		aria-describedby={nameId}
		data-tip="none"
		{tabindex}
		{onclick}
	>
		<span class="sr-only">{t('page.number', { n: number })}</span>
		<span class="bg-muted relative row-start-1 flex [container-type:size] items-center">
			<PagePicture
				{page}
				{share}
				{high}
				found={marked}
				class={[isLeft && 'mr-0', isRight && 'ml-0']}
			/>
			<!-- What came in the way of one that is still to be read, or need not be, is nothing to act on. -->
			{#if page.imageError && (!page.thumbUrl || ['failed', 'noPicture'].includes(status))}
				<span
					class="text-destructive-ink absolute inset-x-3 top-1/2 mt-5 line-clamp-3 text-center text-xs leading-4 text-pretty @max-[10rem]/scan:hidden"
					>{page.imageError}</span
				>
			{/if}
		</span>
		<span
			class={[
				'text-muted-foreground row-start-2 flex min-w-0 items-center gap-1.5 text-sm *:text-xs',
				isLeft && 'flex-row-reverse pl-2',
				isRight && 'pr-2',
				!joined && 'justify-center px-2',
			]}
			style:padding-inline-end={isLeft ? beside : undefined}
			style:padding-inline-start={isRight ? beside : undefined}
		>
			{#if !joined}
				<span
					class="text-foreground flex items-center gap-1.5 text-sm! font-medium tabular-nums"
					aria-hidden="true"
					{...side && tip(t('page.number', { n: number }))}
					>{page.pageNumber}{#if side}<SideMark {side} class="text-muted-foreground" />{/if}</span
				>
			{/if}
			<!-- Half an opening has little room: only why it will not be read is said there. -->
			<PageMark {page} named={!joined || isLeftOut(status) || status === 'noPicture'} />
			{#if doubt}
				<!-- In the words of the button beside the table. -->
				<span
					class="flex min-w-0 items-center gap-1"
					{...tip(`${t('table.check')}: ${doubt}`)}
					data-table-doubt
					><TriangleAlert class="text-warning size-3 shrink-0" aria-hidden="true" /><span
						class={['truncate', joined ? 'sr-only' : '@max-[17rem]/scan:sr-only']}
						>{t('table.check')}</span
					></span
				>
			{/if}
			{#if figure}
				<span class="tabular-nums" {...tip(figure.said)} data-figure
					><span class={joined ? '@max-[17rem]/scan:hidden' : '@max-[11rem]/scan:hidden'}>{figure.said}</span
					><span class={joined ? '@min-[17rem]/scan:hidden' : '@min-[11rem]/scan:hidden'}>{figure.n.toLocaleString(
						getLocale(),
					)}</span
					></span
				>
			{:else if certainty !== null}
				<span
					class="tabular-nums @max-[10rem]/scan:hidden"
					{...tip(t('gallery.sure', { n: Math.round(certainty) }))}
					><span class="@max-[17rem]/scan:hidden"
						>{t('block.confidence', {
							n: Math.round(certainty),
						})}</span
					><span class="@min-[17rem]/scan:hidden">{Math.round(certainty)} %</span></span
				>
			{/if}
		</span>
		{#if tags.size > 0}
			<span
				class={[
					'text-muted-foreground row-start-4 flex min-w-0 items-center justify-center gap-x-3 overflow-hidden px-2 text-xs',
					joined && 'gap-x-2',
				]}
				data-card-tags><CardTags {tags} isHalf={joined} /></span
			>
		{/if}
		{#if finds}
			<span
				class="text-muted-foreground row-start-5 mx-3 line-clamp-3 self-start text-xs leading-4 break-words"
			>
				{#each found.slice(0, 4) as { id, text, ranges }, i (id)}
					{#if i > 0}<br />{/if}
					<MarkedText {text} found={ranges} />
				{/each}
			</span>
		{/if}
	</a>
	<!-- The pictures are free of it until somebody comes to pick. A finger does not come near without pressing. -->
	<label
		class={[
			'absolute top-0 flex size-9 cursor-pointer items-center justify-center transition-opacity duration-(--duration-fast) group-hover/scan:opacity-100 has-focus-visible:opacity-100 pointer-coarse:opacity-100',
			isRight ? 'right-0' : 'left-0',
			!picking && 'opacity-0',
		]}
	>
		<span class="bg-background/70 flex rounded-xs backdrop-blur">
			<Checkbox
				bind:checked={() => picked, () => {}}
				aria-label={t('gallery.pick', { n: number })}
				aria-keyshortcuts={keyOf(GALLERY_KEYS.pick)}
				{tabindex}
				onclick={(e) => onpick(e.shiftKey)}
			/>
		</span>
	</label>
</article>
