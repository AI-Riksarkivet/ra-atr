<script lang="ts">
	// Every place of a word in a volume, as it stands there and as it would: a person picks those that are changed. It is
	// made anew each time that its window opens.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import * as Empty from '@ui-kit/core/empty';
	import { Input } from '@ui-kit/core/input';
	import { pagePath } from '#lib/addresses.ts';
	import { amountOf, listOf } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { look } from './look.svelte.ts';
	import { PageFacts } from './page-facts.svelte.ts';
	import {
		formsOf,
		isMeant,
		placesOf,
		replacementsFor,
		typedAs,
		whyNot,
		writtenIn,
		type Place,
	} from './replacing.ts';

	let { volume, query, onclose }: { volume: Volume; query: string; onclose: () => void } = $props();

	const id = $props.id();
	/** No more are shown, and only what is shown is changed: nobody looks through more at once. */
	const MOST = 2000;
	/** As many rows as fill the window are drawn at once, the others in the next frames. */
	const AT_ONCE = 60;

	/** What is being read has no text that is whole. */
	const isBeingRead = $derived(new Set(volume.pages.filter((page) => library.isRead(page))));
	const texts = $derived(volume.pages.map((page) => new PageFacts(page)));
	const found = $derived(
		placesOf(
			texts.filter(({ page }) => !isBeingRead.has(page)),
			query,
		),
	);
	const places = $derived(found.slice(0, MOST));

	/** By their keys. What is found only while the window is open is not picked: nobody has seen it yet. */
	let picked = $state.raw<ReadonlySet<string>>(
		new Set(untrack(() => places.filter(isMeant).map(({ key }) => key))),
	);
	let typed = $state('');
	const by = $derived(typedAs(typed));

	const open = $derived(places.filter((place) => whyNot(place, query, by) === null));
	const chosen = $derived(open.filter(({ key }) => picked.has(key)));
	const onPages = $derived(new Set(chosen.map(({ page }) => page)).size);
	const forms = $derived(formsOf(open));
	const leftAlone = $derived(
		(['cut', 'cells'] as const)
			.map((why) => ({ why, n: places.filter((place) => place.leftAlone === why).length }))
			.filter(({ n }) => n > 0),
	);

	let drawn = $state(AT_ONCE);
	$effect(() => {
		if (drawn >= places.length) return;
		const frame = requestAnimationFrame(() => (drawn += AT_ONCE));
		return () => cancelAnimationFrame(frame);
	});
	const byPage = $derived([...Map.groupBy(places.slice(0, drawn), ({ page }) => page)]);

	/** Of these all, some or none: what a box over several says. */
	const howMany = (of: readonly Place[]): 'all' | 'some' | 'none' => {
		const n = of.filter(({ key }) => picked.has(key)).length;
		return n === 0 ? 'none' : n < of.length ? 'some' : 'all';
	};
	function pick(of: readonly Place[], isPicked: boolean): void {
		const now = new Set(picked);
		for (const { key } of of)
			if (isPicked) now.add(key);
			else now.delete(key);
		picked = now;
	}

	function replace(): void {
		edits.replace(volume.id, replacementsFor(chosen, query, by));
		onclose();
	}

	/** To a place that a person has to put right on its page. */
	function show(e: MouseEvent, { page, group, line }: Place): void {
		// Into a tab of its own, as any link.
		if (e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		onclose();
		look.led = { page: page.id, target: { group, line } };
		void goto(resolve(pagePath(page)), { replace: opened.volumeId === volume.id });
	}

	const count = (n: number): string => n.toLocaleString(getLocale());
</script>

{#snippet box(of: readonly Place[], label: string, n: number, what?: string)}
	{const now = $derived(howMany(of))}
	<label
		class={[
			'border-border hover:bg-control inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs',
			now !== 'none' && 'border-primary/75 bg-secondary text-secondary-foreground',
		]}
		data-replace-form={what ?? 'all'}
	>
		<Checkbox
			bind:checked={() => howMany(of) === 'all', () => {}}
			bind:indeterminate={() => howMany(of) === 'some', () => {}}
			onclick={() => pick(of, howMany(of) !== 'all')}
		/>
		<span class="wrap-anywhere">{label}</span>
		<span class="tabular-nums">{count(n)}</span>
	</label>
{/snippet}

<div class="flex flex-col gap-3 px-5 pb-3">
	<div class="flex flex-col gap-1">
		<label for="{id}-by" class="text-sm font-medium">{t('replace.by')}</label>
		<Input
			id="{id}-by"
			bind:value={typed}
			autocomplete="off"
			spellcheck={false}
			aria-describedby="{id}-how"
			data-replace-by
		/>
		<p id="{id}-how" class="text-muted-foreground text-xs">{t('replace.how')}</p>
	</div>
	{#if open.length > 0}
		<div class="flex flex-col gap-1.5">
			<div role="group" aria-label={t('replace.pick')} class="flex flex-wrap gap-1">
				{@render box(open, t('replace.all'), open.length)}
				{#if forms.length > 1}
					{#each forms as { key, written, isWhole, places } (key)}
						{@render box(
							places,
							isWhole ? written : t('replace.within', { written }),
							places.length,
							isWhole ? written : `${written}…`,
						)}
					{/each}
				{/if}
			</div>
			<p class="text-muted-foreground text-xs">{t('replace.picked')}</p>
		</div>
	{/if}
	{#if leftAlone.length > 0 || isBeingRead.size > 0 || found.length > places.length}
		<ul class="text-xs" data-replace-notes>
			{#each leftAlone as { why, n } (why)}
				<li>{amountOf(`replace.${why}`, n)}</li>
			{/each}
			{#if isBeingRead.size > 0}
				<li>
					{amountOf('replace.reading', isBeingRead.size, {
						pages: listOf(Array.from(isBeingRead, numberOf)),
					})}
				</li>
			{/if}
			{#if found.length > places.length}
				<li>{t('replace.most', { n: count(places.length), total: count(found.length) })}</li>
			{/if}
		</ul>
	{/if}
</div>

<div class="border-border min-h-0 flex-1 overflow-y-auto border-t pb-3 text-sm">
	{#if places.length === 0}
		<Empty.Root size="sm">
			<Empty.Header><Empty.Title>{t('replace.none')}</Empty.Title></Empty.Header>
		</Empty.Root>
	{/if}
	{#each byPage as [page, its] (page.id)}
		<section aria-label={t('page.number', { n: numberOf(page) })}>
			<h3
				class="border-border bg-popover sticky top-0 z-1 border-b px-5 py-1.5 text-xs font-medium"
			>
				{t('page.number', { n: numberOf(page) })}
			</h3>
			<ul>
				{#each its as place (place.key)}
					{const why = $derived(whyNot(place, query, by))}
					{const [from, to] = $derived(place.range)}
					{const isOn = $derived(why === null && picked.has(place.key))}
					<li
						class="[contain-intrinsic-size:auto_2rem] [content-visibility:auto]"
						data-replace-place={why ?? (isOn ? 'chosen' : 'open')}
					>
						<svelte:element
							this={why === null ? 'label' : 'div'}
							class={[
								'flex items-start gap-2 px-5 py-1.5 leading-5',
								why === null && 'hover:bg-accent/50 cursor-pointer',
								isOn && 'bg-accent',
							]}
						>
							<span class="flex h-5 w-4 shrink-0 items-center">
								{#if why === null}
									<Checkbox
										bind:checked={
											() => picked.has(place.key), (isPicked) => pick([place], isPicked)
										}
										aria-label={t('replace.pick.one', {
											written: place.written,
											page: numberOf(page),
											line: place.number,
										})}
									/>
								{/if}
							</span>
							<span class="text-muted-foreground w-14 shrink-0 text-xs leading-5 tabular-nums"
								>{t('line.name', { n: place.number })}</span
							>
							<span class="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap"
								>{place.text.slice(0, from)}<mark
									class={['text-foreground', isOn && by && 'line-through']}>{place.written}</mark
								>{#if isOn && by}<span class="sr-only">&nbsp;→&nbsp;</span><ins
										class="text-primary ml-1 font-medium no-underline"
										>{writtenIn(place, query, by)}</ins
									>{/if}{place.text.slice(to)}</span
							>
							{#if why === 'cut' || why === 'cells'}
								<span class="text-muted-foreground shrink-0 text-xs leading-5"
									>{t(`replace.why.${why}`)}
									<a
										class="text-primary focus-visible:ring-ring rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2"
										href={resolve(pagePath(page))}
										onclick={(e) => show(e, place)}>{t('replace.show')}</a
									></span
								>
							{:else if why === 'same'}
								<span class="text-muted-foreground shrink-0 text-xs leading-5"
									>{t('replace.why.same')}</span
								>
							{:else if place.isChecked}
								<span class="text-muted-foreground shrink-0 text-xs leading-5"
									>{t('replace.checked')}</span
								>
							{/if}
						</svelte:element>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<div class="border-border flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
	<p class="mr-auto text-sm" aria-live="polite" data-replace-status>
		{#if chosen.length === 0}
			<span class="font-medium"
				>{t(open.length > 0 ? 'replace.nothing' : 'replace.nothing.open')}</span
			>
		{:else}
			<span class="font-medium tabular-nums"
				>{chosen.length < open.length
					? t('replace.some', { n: count(chosen.length), total: count(open.length) })
					: amountOf('replace.every', open.length)}</span
			>
			<span class="text-muted-foreground"
				>{by ? amountOf('replace.on', onPages) : t('replace.missing')}</span
			>
		{/if}
	</p>
	<Button variant="secondary" onclick={onclose}>{t('cancel')}</Button>
	<Button disabled={chosen.length === 0 || !by} onclick={replace} data-action="replace"
		>{chosen.length === 0 ? t('replace') : amountOf('replace.do', chosen.length)}</Button
	>
</div>
