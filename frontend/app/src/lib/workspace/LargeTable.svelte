<script lang="ts">
	// A table with the window to itself: all its rows, and beside them its page, at the place of the chosen cell. Above a
	// table that needs the whole width the page stands over it.
	import { tick, untrack, type Snippet } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import * as Empty from '@ui-kit/core/empty';
	import { SearchInput } from '@ui-kit/core/search-input';
	import {
		ChevronDown,
		ChevronUp,
		Copy,
		Download,
		Minimize2,
		Redo2,
		ScanText,
		TriangleAlert,
		Undo2,
	} from '@lucide/svelte';
	import { csvOf, pageName, plainName, tableRows } from '@ra-atr/document';
	import type { CellRef, PageTarget } from '@ra-atr/page-viewer';
	import { amountOf } from '#lib/amounts.ts';
	import { blockName } from '#lib/block-names.ts';
	import { copy } from '#lib/clipboard.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, keyOf, PAGE_KEYS, SEARCH_KEYS, TABLE_KEYS } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { saveCsv } from '#lib/save-csv.ts';
	import { Panes } from '#lib/ui/panes/index.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { pageBeside, tableWidth } from './beside-table.ts';
	import { cellsAsText } from './copied-cells.ts';
	import { oddRowsInWords } from './fit-in-words.ts';
	import FullScreenButton from './FullScreenButton.svelte';
	import LensButton from './LensButton.svelte';
	import { chooseIn, largeTable, stepOdd, tableOn } from './large-table.svelte.ts';
	import { notesNow } from './notes-now.svelte.ts';
	import Pager from './Pager.svelte';
	import { isOfReading } from './read-notes.ts';
	import { readBlock } from './read.ts';
	import ReadNotes from './ReadNotes.svelte';
	import TableGrid from './TableGrid.svelte';
	import TableTools from './TableTools.svelte';
	import type { TextView } from './text-view.svelte.ts';
	import ToolButton from './ToolButton.svelte';

	let {
		volume,
		view,
		picture,
		onfollow,
	}: {
		volume: Volume;
		view: TextView;
		/** The page. */
		picture: Snippet;
		/** Bring what was chosen into view on the page. */
		onfollow: (to: PageTarget | null) => void;
	} = $props();

	let grid = $state<ReturnType<typeof TableGrid>>();
	let field = $state<HTMLElement | null>(null);
	let tools = $state<ReturnType<typeof TableTools>>();

	const page = $derived(view.page);
	/** The table and the cell that the person was in last, and the page that they are of. */
	let last: { of: TextView; block: string; cell: CellRef | null } | null = null;
	const lastHere = () => (last?.of === view ? last : null);
	const block = $derived(tableOn(view, lastHere()?.block));
	const tables = $derived([...view.tables.keys()]);
	const at = $derived(tables.indexOf(block ?? ''));
	const group = $derived(page.groups.find(({ id }) => id === block));
	const name = $derived(group ? blockName(group) : '');
	const amount = $derived.by(() => {
		const cells = view.tables.get(block ?? '')?.cells;
		if (block === null || !cells) return '';
		const rows = view.rowsOf(block).length;
		return `${amountOf('table.rows', rows)} · ${amountOf('table.columns', cells)}`;
	});

	let wide = $state(0);
	/** As its text was when it was opened, or had another number of columns: the page does not move while one writes. */
	const needed = $derived.by(() => {
		const [own, id] = [view, block];
		void own.tables.get(id ?? '')?.cells;
		return untrack(() => tableWidth(id === null ? [] : own.rowsOf(id).map(({ text }) => text)));
	});
	const beside = $derived(pageBeside(needed, wide));

	/** The finds of what is searched for in the table, and the number of the one that is stepped to; 0 for none yet. */
	const finds = $derived(block !== null && view.wanted ? view.findsIn(block) : []);
	const found = $derived(finds.indexOf(view.finds[view.at]) + 1);
	const stepFind = (by: 1 | -1) => block !== null && onfollow(view.step(by, block));

	const fit = $derived(view.fits.get(block ?? ''));
	const isAsked = $derived(reading.isAsked(page));
	/** What there is to say of the page's reading, as above its text. */
	const notes = $derived(notesNow(page).filter((note) => !isOfReading(note)));

	// There is always a cell chosen in it: in another table or on another page the first one, and after a press beside the
	// table the one that was.
	$effect(() => {
		if (block === null) return;
		const before = lastHere()?.cell;
		const next = chooseIn(view, block, before);
		if (next && next.cell !== before) untrack(() => onfollow(next));
		last = { of: view, block, cell: view.focus.chosenCell };
	});

	// The person has gone back to the page, or elsewhere. In the list of its lines the row that they were in has the
	// keyboard then, and in the running text the button above the table.
	$effect(() => () => {
		largeTable.close();
		void tick().then(() => {
			if (document.activeElement !== document.body) return;
			const row = document.querySelector<HTMLElement>(
				'[data-text-list] [role=treeitem][aria-selected=true]',
			);
			const from = row ?? document.getElementById(`enlarge-${last?.block}`);
			from?.focus({ preventScroll: true });
		});
	});

	/** After a press with the pointer the keys are the table's again. Who came to the button by them stays on it. */
	function giveKeysBack({ target, detail }: MouseEvent): void {
		if (detail > 0 && (target as Element).closest('button[data-action]')) grid?.takeKeys();
	}

	/** Something was chosen from a menu of the toolbar: the table has the keyboard again. */
	let hasActed = false;

	function step(by: 1 | -1): void {
		const next = tables[at + by];
		if (next !== undefined) onfollow(view.choose({ group: next, line: null }));
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (its buttons are what is pressed) -->
<div
	class="sheet m-1.5 mb-0 flex h-11 shrink-0 items-center gap-2 px-2"
	role="toolbar"
	data-glide
	aria-label={t('table.tools')}
	data-print="hide"
	onclick={giveKeysBack}
>
	{#if volume.pages.length > 1}<Pager {volume} {page} />{/if}
	{#if block !== null}
		<h2 class="min-w-0 truncate pl-1 text-sm font-medium" data-table-name>
			{name}<span class="text-muted-foreground font-normal tabular-nums">{` · ${amount}`}</span>
		</h2>
	{/if}
	{#if tables.length > 1}
		<span class="flex shrink-0 items-center">
			<ToolButton
				label={t('table.before')}
				icon={ChevronUp}
				isOff={at < 1}
				onclick={() => step(-1)}
				data-action="table-before"
			/>
			<span class="text-muted-foreground text-xs tabular-nums"
				>{t('n.of', { n: at + 1, total: tables.length })}</span
			>
			<ToolButton
				label={t('table.next')}
				icon={ChevronDown}
				isOff={at === tables.length - 1}
				onclick={() => step(1)}
				data-action="table-next"
			/>
		</span>
	{/if}
	{#if block !== null && fit && fit.odd.size > 0}
		{const step = (by: 1 | -1) => onfollow(stepOdd(view, block, by))}
		{const many = $derived(amountOf('table.odd', fit.odd.size))}
		<span class="flex shrink-0 items-center" data-table-odd>
			<span
				class="mr-1 flex items-center gap-1.5 text-xs tabular-nums"
				{...tip(oddRowsInWords(fit))}
				><TriangleAlert class="text-warning size-3.5" aria-hidden="true" />{many}</span
			>
			<ToolButton
				label={t('table.odd.before')}
				icon={ChevronUp}
				onclick={() => step(-1)}
				data-action="odd-before"
			/>
			<ToolButton
				label={t('table.odd.next')}
				icon={ChevronDown}
				onclick={() => step(1)}
				data-action="odd-next"
			/>
		</span>
	{/if}
	{#if block !== null}
		<TableTools bind:this={tools} {view} {onfollow} onacted={() => grid?.takeKeys()} />
		<LensButton hasKey={false} narrow="max-xl:px-1.5" narrowWords="max-xl:sr-only" />
	{/if}
	<span class="ml-auto flex shrink-0 items-center gap-2">
		{#if edits.canUndo(page) || edits.canRedo(page)}
			<span class="flex items-center">
				<ToolButton
					label={t('undo')}
					icon={Undo2}
					key={PAGE_KEYS.undo}
					isOff={!edits.canUndo(page)}
					onclick={() => onfollow(view.goBack('undo'))}
					data-action="undo"
				/>
				<ToolButton
					label={t('redo')}
					icon={Redo2}
					key={PAGE_KEYS.redo}
					isOff={!edits.canRedo(page)}
					onclick={() => onfollow(view.goBack('redo'))}
					data-action="redo"
				/>
			</span>
		{/if}
		{#if group?.rect}
			<Button
				variant="secondary"
				size="sm"
				class="max-xl:px-1.5"
				aria-label={t('table.again')}
				aria-disabled={isAsked || undefined}
				{...tip(t('table.again.about'))}
				onclick={() => !isAsked && void readBlock(page, group)}
				data-action="read-table"
				><ScanText data-icon="inline-start" /><span class="max-xl:hidden">{t('read.again')}</span
				></Button
			>
		{/if}
		{#if block !== null}
			{const rows = () => view.rowsOf(block).map(({ text }) => text)}
			{const own = $derived(tables.length > 1 ? `${name} ${at + 1}` : name)}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="secondary"
							size="sm"
							class="max-xl:px-1.5"
							aria-label={t('table.export')}
							data-table-export
							><Download data-icon="inline-start" /><span class="max-xl:hidden">{t('export')}</span
							><ChevronDown data-icon="inline-end" /></Button
						>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content
					align="end"
					onCloseAutoFocus={(e: Event) => {
						if (hasActed) {
							e.preventDefault();
							grid?.takeKeys();
						}
						hasActed = false;
					}}
				>
					<DropdownMenu.Item
						onSelect={() => {
							hasActed = true;
							void copy({ text: cellsAsText(tableRows(rows()) ?? []) });
						}}
						data-action="copy-table"><Copy />{t('table.copy')}</DropdownMenu.Item
					>
					<DropdownMenu.Item
						onSelect={() => {
							hasActed = true;
							void saveCsv(`${plainName(pageName(page))} ${own}`, csvOf(tableRows(rows()) ?? []));
						}}
						data-action="save-table"><Download />{t('table.save')}</DropdownMenu.Item
					>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
		<FullScreenButton />
	</span>
	<Button
		variant="secondary"
		size="sm"
		aria-keyshortcuts={keyOf(PAGE_KEYS.leave)}
		data-action="leave-table"
		onclick={() => largeTable.close()}
		><Minimize2 data-icon="inline-start" />{t('table.leave')}</Button
	>
</div>
<div class="min-h-0 flex-1 md:p-1.5" data-large-table>
	<div class="h-full" bind:clientWidth={wide}>
		{#if wide > 0}
			<Panes
				name={beside === null ? 'ra-atr-panes-table' : 'ra-atr-panes-table-beside'}
				stacked={beside === null}
				least={beside === null ? 160 : 320}
				before={{
					content: picture,
					usual: ({ height }) => beside ?? 0.4 * height,
					least: beside === null ? 96 : 240,
					label: t(beside === null ? 'panes.page.height' : 'panes.page.width'),
					show: t('panes.page.show'),
				}}
				after={null}
				wording={{ size: (n) => t('panes.pixels', { n }), shut: t('panes.shut') }}
			>
				<div
					class="border-border bg-card flex h-full flex-col overflow-hidden md:rounded-lg md:border"
				>
					{#if notes.length > 0}
						<div class="border-border flex shrink-0 flex-col gap-3 border-b p-3">
							<ReadNotes {page} {notes} />
						</div>
					{/if}
					{#if block === null}
						<Empty.Root size="sm" class="h-full">
							<Empty.Header
								><Empty.Title>{t(
									isAsked
										? 'table.none.yet'
										: 'table.none',
								)}</Empty.Title></Empty.Header
							>
						</Empty.Root>
					{:else}
						<div
							class="border-border flex h-10 shrink-0 items-center gap-1 border-b px-2 text-xs"
							role="presentation"
							onclick={giveKeysBack}
						>
							<!-- Enter goes from find to find. Escape clears the field, and is the way back to the table. -->
							<span
								role="presentation"
								onkeydowncapture={(e) => {
									// Its button is pressed with Enter itself.
									if (e.isComposing || e.target !== field) return;
									const key = keyIn(SEARCH_KEYS, e);
									if (key) stepFind(key === 'before' ? -1 : 1);
									else if (e.key === 'Escape') {
										view.query = '';
										grid?.takeKeys();
									} else return;
									e.preventDefault();
									e.stopPropagation();
								}}
							>
								<SearchInput
									bind:ref={field}
									bind:value={view.query}
									size="sm"
									label={t('table.search')}
									clearLabel={t('search.clear')}
									aria-keyshortcuts={keyOf(TABLE_KEYS.find)}
									{...tip(t('search.how'))}
									class="w-64"
									data-table-search
								/>
							</span>
							{#if view.wanted}
								<span
									class="text-muted-foreground shrink-0 pl-1 tabular-nums"
									role="status"
									data-table-finds
									>{found > 0 ? t('n.of', { n: found, total: finds.length }) : finds.length}</span
								>
								<ToolButton
									label={t('text.find.before')}
									icon={ChevronUp}
									key={SEARCH_KEYS.before}
									isOff={finds.length === 0}
									onclick={() => stepFind(-1)}
									data-action="find-before"
								/>
								<ToolButton
									label={t('text.find.next')}
									icon={ChevronDown}
									key={SEARCH_KEYS.next}
									isOff={finds.length === 0}
									onclick={() => stepFind(1)}
									data-action="find-next"
								/>
							{/if}
							{#if view.cells.area}
								<!-- A screen reader hears it below. -->
								<span class="ml-auto truncate tabular-nums" aria-hidden="true" data-cells-chosen
									>{view.said}</span
								>
							{/if}
						</div>
						{#key block}
							<TableGrid
								bind:this={grid}
								{view}
								{block}
								label="{name}, {amount}"
								{onfollow}
								onmenu={(place) => tools?.openAt(place)}
								onfind={() => {
									field?.focus();
									(field as HTMLInputElement | null)?.select();
								}}
							/>
						{/key}
						<p class="sr-only" aria-live="polite">{view.said}</p>
					{/if}
				</div>
			</Panes>
		{/if}
	</div>
</div>
