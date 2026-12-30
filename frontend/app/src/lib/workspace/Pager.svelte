<script lang="ts">
	// To the page before, to the one after, and to any other by its number. It is the first of the tools over the open
	// page; a table or a comparison that has the window to itself has it in its bar.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { cn } from '@ui-kit/core/utils';
	import { ChevronLeft, ChevronRight, X } from '@lucide/svelte';
	import { pagePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { byScan, numberOf } from '#lib/scans/pages.ts';
	import { PATIENCE, scans } from '#lib/scans/scans.svelte.ts';
	import SideMark from '#lib/scans/SideMark.svelte';
	import type { ImageDocument } from '#lib/types.ts';
	import { showTip, tip } from '#lib/ui/tips/index.ts';

	import { galleryOf } from './gallery-state.svelte.ts';
	import { roundOf } from './round.ts';

	let {
		volume,
		page,
		place = 'bar',
	}: { volume: Volume; page: ImageDocument; place?: keyof typeof PLACES } = $props();

	const PLACES = {
		bar: 'border-border bg-card rounded-lg border p-1',
		/** The box is the toolbar's. */
		toolbar: '',
	};

	/** The gallery's pages in its order, where the person goes through those. */
	const round = $derived(roundOf(volume, page));
	const pages = $derived(round ?? volume.pages);
	const at = $derived(pages.indexOf(page));
	const scansThere = $derived(byScan(volume.pages));
	const count = $derived(scansThere.length);
	/** Only some pages of the volume were opened, or the archive has left some out: the last number says no more how many. */
	const hasGaps = $derived(scansThere.some(([{ pageNumber }], i) => pageNumber !== i + 1));
	const placeOf = (number: number): string =>
		hasGaps
			? t('pager.place', {
					n: scansThere.findIndex(([{ pageNumber }]) => pageNumber === number) + 1,
					total: count,
				})
			: `/ ${count}`;
	const before = $derived(pages[at - 1]);
	const after = $derived(pages[at + 1]);
	const isCut = $derived(volume.pages.some(({ part }) => part?.side));
	/** The field is as wide for every page, in characters: the arrows beside it stay where they are. */
	const width = $derived(
		Math.max(
			...[scansThere[0], scansThere.at(-1)!].map(
				([{ pageNumber }]) => `${pageNumber} ${placeOf(pageNumber)}`.length,
			),
		),
	);

	/** What was typed in place of the open page's number. */
	let typed = $state<string | null>(null);
	const shown = $derived(typed ?? String(page.pageNumber));
	/** There is no page of that number: what there is to say of it. */
	let refused = $state<string | null>(null);

	const forget = (): void => {
		typed = refused = null;
	};

	async function go(field: HTMLInputElement): Promise<void> {
		const name = typed ?? '';
		const to = name ? await scans.pageCalled(name, volume, AbortSignal.timeout(PATIENCE)) : page;
		// Something else is typed there by now.
		if (typed !== null && typed !== name) return;
		if (to) {
			// The arrows turn the pages again.
			field.blur();
			if (to !== page) void goto(resolve(pagePath(to)), { replace: true, reset: false });
			return;
		}
		// The field was left meanwhile.
		if (typed === null) return;
		refused = hasGaps
			? t('pager.none.some', {
					typed: name.trim(),
					n: count,
					first: scansThere[0][0].pageNumber,
					last: scansThere.at(-1)![0].pageNumber,
				})
			: t('pager.none', { typed: name.trim(), n: count });
		field.select();
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
			field.animate({ translate: ['0', '-4px', '4px', '-3px', '3px', '0'] }, 240);
		showTip(field);
	}
</script>

<nav
	class="min-w-0 shrink-0"
	aria-label={t('pager.label')}
	data-sveltekit-replacestate
	data-sveltekit-reset="false"
>
	<div class={cn('flex w-fit max-w-full items-center gap-0.5', PLACES[place])}>
		<Button
			variant="ghost"
			size="icon-xs"
			href={before ? resolve(pagePath(before)) : '#'}
			disabled={!before}
			aria-label={t('pager.before')}
			aria-keyshortcuts={keyOf(PAGE_KEYS.before)}><ChevronLeft class="size-4" /></Button
		>
		<!-- What does not fit beside the number goes into a second row, which is not seen. -->
		<label
			class="border-field-line has-focus-visible:ring-primary has-aria-invalid:ring-destructive hover:bg-control relative flex h-6 min-w-0 cursor-text flex-wrap content-start justify-center gap-x-1 overflow-hidden rounded-sm border text-xs leading-5.5 tabular-nums has-focus-visible:z-10 has-focus-visible:ring-2"
			style:width="calc({width}ch + {isCut ? 3 : 1.5}rem)"
		>
			<input
				class="field-sizing-content h-5.5 max-w-full min-w-0 text-right font-medium outline-none"
				size={shown.length || 1}
				inputmode="numeric"
				enterkeyhint="go"
				autocomplete="off"
				aria-label={t('pager.go')}
				aria-invalid={refused !== null}
				aria-keyshortcuts={refused === null ? keyOf(PAGE_KEYS.go) : undefined}
				{...tip(refused)}
				data-page-field
				bind:value={
					() => shown,
					(to) => {
						typed = to;
						refused = null;
					}
				}
				onfocus={(e) => e.currentTarget.select()}
				onclick={(e) => e.currentTarget.select()}
				onblur={forget}
				onkeydown={(e) => {
					if (e.key === 'Enter') void go(e.currentTarget);
					if (e.key === 'Escape') e.currentTarget.blur();
				}}
			/>
			<span class="text-muted-foreground shrink-0">{placeOf(page.pageNumber)}</span>
			{#if page.part?.side && typed === null}
				<!-- Which of the opening's two pages it is. -->
				<span
					class="text-primary ml-1 flex h-5.5 shrink-0 items-center"
					{...tip(t('page.number', { n: numberOf(page) }))}
				>
					<SideMark side={page.part.side} />
				</span>
			{/if}
		</label>
		<Button
			variant="ghost"
			size="icon-xs"
			href={after ? resolve(pagePath(after)) : '#'}
			disabled={!after}
			aria-label={t('pager.after')}
			aria-keyshortcuts={keyOf(PAGE_KEYS.after)}><ChevronRight class="size-4" /></Button
		>
		{#if round}
			<Button
				variant="secondary"
				size="xs"
				class="ml-0.5 tabular-nums"
				onclick={() => (galleryOf(volume).round = null)}
				{...tip(t('pager.round.about'))}
				data-round
				>{t('pager.round', { n: at + 1, total: round.length })}
				<!-- Else the tools take a second row in a small window. -->
				<span class="max-xl:sr-only">{t(
					'pager.round.where',
				)}</span><X data-icon="inline-end" /></Button
			>
		{/if}
	</div>
	<span class="sr-only" role="alert">{refused}</span>
</nav>
