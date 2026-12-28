<script lang="ts">
	// To the page before, to the one after, and to any other by its number. It stands at the foot of the volume's pages, and
	// in the same corner over the open page where those cannot be seen; a table or a comparison that has the window to
	// itself has it in its bar.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { cn } from '@ui-kit/core/utils';
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { pagePath } from '#lib/addresses.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { byScan, numberOf } from '#lib/scans/pages.ts';
	import { PATIENCE, scans } from '#lib/scans/scans.svelte.ts';
	import SideMark from '#lib/scans/SideMark.svelte';
	import type { ImageDocument } from '#lib/types.ts';
	import { JOINED } from '#lib/ui/joined.ts';
	import { showTip, tip } from '#lib/ui/tips/index.ts';

	let {
		volume,
		page,
		place = 'bar',
	}: { volume: Volume; page: ImageDocument; place?: keyof typeof PLACES } = $props();

	const PLACES = {
		bar: 'shrink-0',
		strip: 'border-border border-t p-2',
		page: 'pointer-events-auto absolute bottom-2 left-2 z-10 max-w-[calc(100%-14rem)]',
	};
	const ARROW = 'border-field-line min-w-6 shrink-99';
	const isInStrip = $derived(place === 'strip');

	const at = $derived(volume.pages.findIndex(({ id }) => id === page.id));
	const count = $derived(byScan(volume.pages).length);
	const before = $derived(volume.pages[at - 1]);
	const after = $derived(volume.pages[at + 1]);
	const isCut = $derived(volume.pages.some(({ part }) => part?.side));
	/** The field is as wide for every page, in characters: the arrows beside it stay where they are. */
	const width = $derived(
		Math.max(...volume.pages.map(({ pageNumber }) => `${pageNumber} / ${count}`.length)),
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
		refused = t('pager.none', { typed: name.trim(), n: count });
		field.select();
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
			field.animate({ translate: ['0', '-4px', '4px', '-3px', '3px', '0'] }, 240);
		showTip(field);
	}
</script>

<nav
	class={PLACES[place]}
	aria-label={t('pager.label')}
	data-sveltekit-replacestate
	data-sveltekit-reset="false"
>
	<div
		class={cn(
			JOINED,
			'bg-card h-8 max-w-full rounded-md',
			isInStrip && 'mx-auto w-full max-w-56',
			place === 'page' && 'shadow-sm',
		)}
	>
		<Button
			variant="secondary"
			size="icon"
			class={ARROW}
			href={before ? resolve(pagePath(before)) : '#'}
			disabled={!before}
			aria-label={t('pager.before')}
			aria-keyshortcuts={keyOf(PAGE_KEYS.before)}><ChevronLeft /></Button
		>
		<!-- Where there is too little room, the arrows give way first. What does not fit beside the number then goes into a
		     second row, which is not seen. -->
		<label
			class="border-field-line has-focus-visible:ring-primary has-aria-invalid:ring-destructive relative flex min-w-0 grow cursor-text flex-wrap content-start justify-center gap-x-1 overflow-hidden border text-sm leading-7.5 tabular-nums has-focus-visible:z-10 has-focus-visible:ring-2"
			style:width="calc({width}ch + {isInStrip ? 0.5 : isCut ? 3 : 1.5}rem)"
		>
			<input
				class="field-sizing-content h-7.5 max-w-full min-w-0 text-right font-medium outline-none"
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
			<span class="text-muted-foreground shrink-0">/ {count}</span>
			{#if !isInStrip && page.part?.side && typed === null}
				<!-- Which of the opening's two pages it is: in the strip that one is marked. -->
				<span
					class="text-primary ml-1 flex h-7.5 shrink-0 items-center"
					{...tip(t('page.number', { n: numberOf(page) }))}
				>
					<SideMark side={page.part.side} />
				</span>
			{/if}
		</label>
		<Button
			variant="secondary"
			size="icon"
			class={ARROW}
			href={after ? resolve(pagePath(after)) : '#'}
			disabled={!after}
			aria-label={t('pager.after')}
			aria-keyshortcuts={keyOf(PAGE_KEYS.after)}><ChevronRight /></Button
		>
	</div>
	<span class="sr-only" role="alert">{refused}</span>
</nav>
