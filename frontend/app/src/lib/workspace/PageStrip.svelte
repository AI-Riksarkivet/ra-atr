<script lang="ts">
	// The volume's pages beside the open one: a card for each scan, on which an opening has its two pages side by side,
	// with its number and where they stand beneath. One stop for the Tab key, whose arrows go through the pages.
	import type { Attachment } from 'svelte/attachments';
	import { resolve } from '$app/paths';
	import { cn } from '@ui-kit/core/utils';
	import { pagePath } from '#lib/addresses.ts';
	import { galleryOf } from './gallery-state.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { byScan, numberOf, sharesOf } from '#lib/scans/pages.ts';
	import type { ImageDocument, Point, Rect } from '#lib/types.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import PageMark from './PageMark.svelte';
	import PagePicture from './PagePicture.svelte';
	import { stepFrom } from './page-steps.ts';
	import SeenPart from './SeenPart.svelte';

	let {
		volume,
		page: open,
		seen = null,
		onlook,
	}: {
		volume: Volume;
		page: ImageDocument;
		/** The part of the open page that is in view, in shares of it; null while all of it is. */
		seen?: Rect | null;
		/** Bring this place of it into view. */
		onlook: (at: Point, isHeld: boolean) => void;
	} = $props();

	/** The others are drawn when they come near. */
	const near = new Near();

	const intoView = (card: Element): void => bringIntoView(card, 'center');
	/** Wider or narrower, the pages stand in other rows. */
	const keepInView: Attachment<HTMLElement> = (strip) => {
		let { clientWidth } = strip;
		const observer = new ResizeObserver(() => {
			if (strip.clientWidth === clientWidth) return;
			({ clientWidth } = strip);
			const here = strip.querySelector('[aria-current=page]');
			if (here) intoView(here);
		});
		observer.observe(strip);
		return () => observer.disconnect();
	};

	/** The others turn the open page, here as well. */
	const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

	/** Arrows go through the pages: up and down by the rows that they stand in. */
	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }): void {
		const link = (e.target as Element).closest('a');
		if (!link || !KEYS.includes(e.key)) return;
		// The page view turns the page with these.
		e.preventDefault();
		const cells = [...e.currentTarget.querySelectorAll('li')];
		const inRow = cells.filter(({ offsetTop }) => offsetTop === cells[0].offsetTop).length;
		const scans = cells.map((cell) => [...cell.querySelectorAll('a')]);
		stepFrom(scans, link, e.key, inRow)?.focus();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav
	class="min-h-0 w-full flex-1 overflow-y-auto p-2"
	aria-label={t('strip.label')}
	data-tip-side="right"
	data-print="hide"
	{onkeydown}
	{@attach keepInView}
>
	<ul class="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] items-start gap-1.5">
		{#each byScan(volume.pages) as scan (scan[0].id)}
			{const isOpen = $derived(scan.some(({ id }) => id === open.id))}
			{const isNear = $derived(isOpen || near.has(scan[0].id))}
			{const shares = $derived(sharesOf(scan))}
			<!-- What is said beneath the picture is in the links' names. -->
			<li
				class={cn(
					'group/scan relative flex rounded-md transition-colors duration-(--duration-fast) [contain-intrinsic-size:auto_13rem] [content-visibility:auto]',
					isOpen ? 'bg-secondary' : 'bg-control/50 hover:bg-control-hover',
					!isNear && 'min-h-40',
				)}
				data-scan={scan[0].id}
				{@attach near.row}
			>
				{#each scan as page, i (page.id)}
					{const here = $derived(page.id === open.id)}
					<a
						href={resolve(pagePath(page))}
						onclick={() => (galleryOf(volume).round = null)}
						data-sveltekit-replacestate
						data-sveltekit-reset="false"
						tabindex={here ? 0 : -1}
						aria-current={here ? 'page' : undefined}
						aria-label="{t('page.number', { n: numberOf(page) })}: {t(
							`page.status.${reading.statusOf(page)}`,
						)}"
						class="group/page min-w-0 flex-1 scroll-my-2 pt-2 pr-px pb-8 outline-none first-of-type:pl-2 last-of-type:pr-2"
						{@attach here && intoView}
					>
						{#if isNear}
							<PagePicture
								{page}
								height={9}
								high={near.isHere(scan[0].id) ? 144 : 0}
								share={shares[i]}
								plain
								class={cn(
									'rounded-2xs group-focus-visible/page:outline-ring shadow-sm ring-1 transition-shadow duration-(--duration-fast) group-focus-visible/page:z-20 group-focus-visible/page:outline-2 group-focus-visible/page:outline-offset-2',
									page.part?.side === 'left' && 'mr-0',
									page.part?.side === 'right' && 'ml-0',
									here
										? 'ring-primary z-10 ring-2 forced-colors:outline-4!'
										: 'ring-foreground/15 group-hover/page:ring-primary/60 group-hover/page:ring-2',
								)}
							>
								{#if here && seen}<SeenPart {seen} {onlook} />{/if}
							</PagePicture>
						{/if}
					</a>
				{/each}
				<span
					class="pointer-events-none absolute inset-x-0 bottom-1.5 flex items-center justify-center gap-1.5"
					aria-hidden="true"
				>
					{#if isNear && scan.length > 1}
						<PageMark page={scan[0]} />
					{:else}
						<span class="w-2"></span>
					{/if}
					<span
						class={cn(
							'min-w-6 rounded-sm px-1.5 text-center text-xs leading-5 font-medium tabular-nums',
							isOpen
								? 'bg-primary text-primary-foreground'
								: 'text-muted-foreground group-hover/scan:text-foreground',
						)}>{scan[0].pageNumber}</span
					>
					{#if isNear}<PageMark page={scan.at(-1)!} />{/if}
				</span>
			</li>
		{/each}
	</ul>
</nav>
