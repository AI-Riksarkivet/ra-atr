<script lang="ts">
	// How much of what the models have read of a volume is wrong: over all its pages, and on each of them. The texts are
	// taken as they are when this is opened: a reading that is under way changes them with every word.
	import { getAbortSignal, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import * as Empty from '@ui-kit/core/empty';
	import { Progress } from '@ui-kit/core/progress';
	import { Select } from '@ui-kit/core/select';
	import { Switch } from '@ui-kit/core/switch';
	import {
		ChevronDown,
		ChevronsUpDown,
		ChevronUp,
		CircleQuestionMark,
		Download,
		FileInput,
	} from '@lucide/svelte';
	import { pagePath } from '#lib/addresses.ts';
	import { amountOf, listOf, percentOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { nameOfFile, scanName, type Volume } from '#lib/library/library.svelte.ts';
	import { saveCsv } from '#lib/save-csv.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
	import { promptInFull } from '#lib/text-names.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import { showTip, tip } from '#lib/ui/tips/index.ts';
	import { comparing } from '#lib/workspace/comparing.svelte.ts';
	import PagePicture from '#lib/workspace/PagePicture.svelte';
	import type { Choice } from './choice.svelte.ts';
	import {
		commonOf,
		measurePages,
		shareOf,
		sorted,
		tableOf,
		together,
		type MeasuredPage,
	} from './measure.ts';
	import {
		besideEachOther,
		CHECKED,
		countOf,
		isTruth,
		nameOf,
		namesOf,
		readingOf,
		textsIn,
		yardsticksIn,
		type Source,
	} from './texts.ts';

	let { volume, choice, onclose }: { volume: Volume; choice: Choice; onclose: () => void } =
		$props();

	const id = $props.id();
	const pages = untrack(() => textsIn(volume));
	const yardsticks = yardsticksIn(pages);
	const against = $derived(
		yardsticks.find(({ source }) => source === choice.against) ?? yardsticks[0],
	);
	/** There is ground truth: the figures say what is wrong, and not only what differs. */
	const isKnown = $derived(!!against && isTruth(against.source));
	const about = $derived.by(() => {
		if (isKnown)
			return t(against.source === CHECKED ? 'accuracy.what.checked' : 'accuracy.what.files');
		const isAnywhere = yardsticks.some(({ source }) => isTruth(source));
		return `${t('accuracy.what.apart')}${isAnywhere ? '' : ` ${t('accuracy.what.how')}`}`;
	});

	let measured = $state.raw<readonly MeasuredPage[] | null>(null);
	let done = $state(0);
	$effect(() => {
		if (!against) return;
		const { source } = against;
		const signal = getAbortSignal();
		measured = null;
		done = 0;
		// What is on the pages may change meanwhile: it is measured once all the same.
		untrack(() => measurePages(pages, source, { signal, onpage: (n) => (done = n) })).then(
			(them) => (measured = them),
			(why) => {
				if (!signal.aborted) throw why;
			},
		);
	});

	/** What has read them, first what has read the most of them. */
	const counts = $derived(countOf(measured?.map(({ by }) => by.keys()) ?? []));
	const readings = $derived(counts.map(({ source }) => source));
	/** All that is named here: each is to be told apart from the others. */
	const beside = $derived([...readings, ...yardsticks.map(({ source }) => source)]);
	const named = (source: Source): string => nameOf(source, beside);
	const common = $derived(commonOf(measured ?? []));
	/** Each has read the same pages. */
	const isEven = $derived(counts.every(({ pages }) => pages === measured?.length));
	/** Those that can be held against one another have not. */
	const isUneven = $derived(
		common.pages.length > 0 &&
			counts.some(
				({ source, pages }) => common.readings.includes(source) && pages > common.pages.length,
			),
	);
	const isMoved = $derived(
		measured?.some(({ by }) => [...by.values()].some((its) => its.inOrder !== its.wrong)),
	);

	const sortedBy = $derived(
		choice.by === 'page' || readings.includes(choice.by ?? '') ? choice.by! : readings[0],
	);
	const rows = $derived(sorted(measured ?? [], sortedBy, choice));
	/** As much as the longest bar stands for. */
	const most = $derived(
		Math.max(
			0.001,
			...rows.flatMap(({ by }) => [...by.values()].map((its) => shareOf(its, 'letters', choice))),
		),
	);

	const COLUMNS = $derived(
		`grid-template-columns: minmax(12rem, 16rem) repeat(${readings.length}, minmax(8rem, 1fr))`,
	);
	/** So high is a page's row, in rem. */
	const ROW = 3.5;
	const near = new Near('[role=table]');

	/** Where the person was in the list, when they come back to it from a page. */
	const putBack = (list: HTMLElement): void => void (list.scrollTop = choice.at);

	/** Open the page, with that reading of it beside what it is measured against. */
	function open(e: MouseEvent, { page, by }: MeasuredPage, reading: Source): void {
		// Into a tab of its own, as any link.
		if (e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		const texts = pages.find((its) => its.page === page)!;
		const its = [reading, ...readings].find((source) => by.has(source))!;
		const both = besideEachOther(texts, against.source, its);
		if (both) comparing.with(page, both.other, both.own);
		else comparing.end();
		onclose();
		void goto(resolve(pagePath(page)));
	}

	function save(): void {
		const table = tableOf(measured!, readings, against.source);
		void saveCsv(`${nameOfFile(volume)} ${isKnown ? 'CER' : t('compare')}`, table);
	}
</script>

{#snippet head(by: Source | 'page', below?: string)}
	{const isBy = $derived(sortedBy === by)}
	{const { name, asked } = $derived(
		by === 'page' ? { name: t('accuracy.page'), asked: null } : namesOf(by, beside),
	)}
	{const prompt = $derived(asked && promptInFull(readingOf(by)))}
	{const Icon = $derived(!isBy ? ChevronsUpDown : choice.isDown ? ChevronDown : ChevronUp)}
	<div
		class="flex min-w-0 flex-col items-start px-1.5 py-1"
		role="columnheader"
		aria-sort={isBy ? (choice.isDown ? 'descending' : 'ascending') : undefined}
	>
		<Button
			variant="ghost"
			size="sm"
			class="h-auto max-w-full min-w-0 items-start justify-start gap-1 px-1.5 py-1 text-left font-semibold whitespace-normal"
			{...tip(prompt && `${t('prompt')}: ${prompt}`)}
			onclick={() => choice.sort(by, sortedBy)}
			><span class="flex min-w-0 flex-col gap-0.5"
				><span class="line-clamp-3 leading-5 wrap-anywhere">{name}</span>{#if asked}<span
						class="text-muted-foreground line-clamp-5 text-xs leading-4 font-normal wrap-anywhere"
						>{asked}</span
					>{/if}</span
			><Icon class={['mt-0.5', !isBy && 'text-muted-foreground/60']} /></Button
		>
		{#if below}<span class="text-muted-foreground px-1.5 pb-1 text-xs">{below}</span>{/if}
	</div>
{/snippet}

{#snippet total(name: string, of: readonly MeasuredPage[], shown = readings)}
	<div class="border-border border-b pt-3 pb-3.5" role="rowgroup">
		<p class="text-muted-foreground px-3 pb-1 text-xs">{name}</p>
		{#each ['letters', 'words'] as const as what (what)}
			<div class="grid items-baseline" style={COLUMNS} role="row">
				<span class="px-3" role="rowheader">
					<button
						type="button"
						class="focus-visible:ring-ring inline-flex cursor-help items-center gap-1.5 rounded-sm text-sm outline-none focus-visible:ring-2"
						{...tip(
							t(`accuracy.${what}.about`, {
								text: t(isKnown ? 'accuracy.of.truth' : 'accuracy.of.other'),
							}),
						)}
						onclick={({ currentTarget }) => showTip(currentTarget)}
						>{t(isKnown ? `accuracy.${what}` : `accuracy.${what}.apart`)}<CircleQuestionMark
							class="text-muted-foreground size-3"
						/></button
					>
				</span>
				{#each readings as reading (reading)}
					<span
						class={[
							'px-3 whitespace-nowrap tabular-nums',
							what === 'letters' ? 'text-xl font-semibold' : 'text-sm',
						]}
						role="cell"
						>{shown.includes(reading)
							? percentOf(shareOf(together(of, reading), what, choice))
							: '–'}</span
					>
				{/each}
			</div>
		{/each}
	</div>
{/snippet}

<div class="flex flex-col gap-4 px-7 pt-7 pb-5">
	<div class="flex flex-col gap-1.5">
		<Dialog.Title>{t('accuracy')}</Dialog.Title>
		{#if against}<Dialog.Description>{about}</Dialog.Description>{/if}
	</div>
	{#if against}
		<div class="flex items-center gap-3 text-sm">
			<label for="{id}-against">{t('accuracy.truth')}</label>
			<Select
				id="{id}-against"
				size="sm"
				value={against.source}
				options={yardsticks.map(({ source, pages }) => ({
					value: source,
					label: `${isTruth(source) ? nameOf(source) : t('accuracy.without', { name: named(source) })} · ${amountOf('pages', pages)}`,
				}))}
				onValueChange={(source) => {
					choice.against = source;
					choice.at = 0;
				}}
			/>
		</div>
	{/if}
</div>

{#if !against}
	<Empty.Root size="sm" class="border-border border-t py-10">
		<Empty.Header>
			<Empty.Title>{t('accuracy.none')}</Empty.Title>
			<Empty.Description>{t('accuracy.none.how')}</Empty.Description>
		</Empty.Header>
		<Empty.Content>
			<Button
				variant="secondary"
				size="sm"
				onclick={() => volumeActions.ask('import', volume)}
				data-action="import"><FileInput data-icon="inline-start" />{t('import.volume')}</Button
			>
		</Empty.Content>
	</Empty.Root>
{:else if !measured}
	<!-- As high as the table will be: nothing jumps when it is there. -->
	<div
		class="border-border flex shrink flex-col justify-center border-t px-7"
		style:height="{ROW * against.pages + 11}rem"
	>
		<div class="animate-in fade-in fill-mode-both flex flex-col gap-3 delay-300">
			<p class="text-muted-foreground text-sm">{t('accuracy.working')}</p>
			<Progress value={(100 * done) / against.pages} aria-label={t('accuracy.working')} />
		</div>
	</div>
{:else if measured.length === 0}
	<Empty.Root size="sm" class="border-border border-t py-10">
		<Empty.Header>
			<Empty.Title>{t('accuracy.none')}</Empty.Title>
			<Empty.Description>{amountOf('accuracy.left', against.pages)}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{:else}
	<div
		class="border-border min-h-0 flex-1 overflow-auto border-t px-4"
		onscroll={({ currentTarget }) => (choice.at = currentTarget.scrollTop)}
		{@attach putBack}
	>
		<div role="table" style:min-width="{12 + 8 * readings.length}rem">
			<div
				class="border-border bg-popover sticky top-0 z-10 grid items-start border-b"
				style={COLUMNS}
				role="row"
			>
				{@render head('page')}
				{#each counts as { source, pages } (source)}
					{@render head(source, isEven ? undefined : amountOf('pages', pages))}
				{/each}
			</div>
			{@render total(isEven ? amountOf('pages', rows.length) : t('accuracy.each'), measured)}
			{#if isUneven}
				{const isAll = $derived(common.readings.length === readings.length)}
				{@render total(
					amountOf('accuracy.common', common.pages.length, {
						who: isAll ? t('accuracy.common.all') : listOf(common.readings.map(named)),
					}),
					common.pages,
					common.readings,
				)}
			{/if}
			<div role="rowgroup">
				<p class="text-muted-foreground px-3 pt-3 pb-1 text-xs">
					{t(isKnown ? 'accuracy.pages' : 'accuracy.pages.apart')}
				</p>
				{#each rows as row (row.page.id)}
					{const { page, by } = $derived(row)}
					{const name = $derived(scanName(page, volume))}
					<div
						class="border-border hover:bg-accent/50 has-focus-visible:ring-ring relative grid items-center border-t [content-visibility:auto] has-focus-visible:ring-2 has-focus-visible:ring-inset"
						style="{COLUMNS}; height: {ROW}rem"
						role="row"
						data-scan={page.id}
						{@attach near.row}
					>
						<span class="flex min-w-0 items-center gap-3 px-3" role="rowheader">
							<span class="flex h-11 w-14 shrink-0 items-center justify-center">
								{#if near.has(page.id)}<PagePicture {page} height={2.75} plain />{/if}
							</span>
							<a
								href={resolve(pagePath(page))}
								class="flex min-w-0 flex-col outline-none after:absolute after:inset-0"
								onclick={(e) => open(e, row, sortedBy)}
							>
								<span class="text-sm font-medium tabular-nums">{numberOf(page)}</span>
								{#if name}<span class="text-muted-foreground truncate text-xs">{name}</span>{/if}
							</a>
						</span>
						{#each readings as reading (reading)}
							{const its = $derived(by.get(reading))}
							{const share = $derived(its && shareOf(its, 'letters', choice))}
							<span class="flex min-w-0 items-center gap-3 px-3 text-sm" role="cell">
								{#if share === undefined}
									<span class="text-muted-foreground">–</span>
								{:else}
									<!-- Over the row's own link, which shows what the list is sorted by. -->
									<a
										href={resolve(pagePath(page))}
										class="group/share focus-visible:ring-ring relative z-1 -mx-1.5 flex h-8 min-w-0 flex-1 items-center gap-3 rounded-sm px-1.5 outline-none focus-visible:ring-2"
										aria-label={t('accuracy.beside', {
											name: named(reading),
											share: percentOf(share),
											other: named(against.source),
										})}
										data-share={reading}
										onclick={(e) => open(e, row, reading)}
									>
										<span
											class="decoration-muted-foreground/50 group-hover/share:decoration-foreground w-13 shrink-0 whitespace-nowrap tabular-nums underline underline-offset-4"
											>{percentOf(share)}</span
										>
										<span class="h-2 min-w-0 flex-1" aria-hidden="true"
											><span
												class="bg-highlight block h-full rounded-r-sm"
												style:width="{(100 * share) / most}%"
											></span></span
										>
									</a>
								{/if}
							</span>
						{/each}
					</div>
				{/each}
				{#if measured.length < against.pages}
					<p class="border-border text-muted-foreground border-t px-3 py-3 text-xs">
						{amountOf('accuracy.left', against.pages - measured.length)}
					</p>
				{/if}
			</div>
		</div>
	</div>
{/if}

<div class="border-border flex flex-wrap items-center justify-end gap-3 border-t px-7 py-4">
	{#if isMoved}
		<label class="mr-auto flex items-center gap-2.5 text-sm">
			<Switch bind:checked={choice.isOrdered} />{t('accuracy.order')}
		</label>
	{/if}
	{#if measured && measured.length > 0}
		<Button variant="secondary" onclick={save} data-action="save-csv"
			><Download data-icon="inline-start" />{t('accuracy.save')}</Button
		>
	{/if}
	<Button variant="secondary" onclick={onclose}>{t('close')}</Button>
</div>
