<script lang="ts">
	// What was read on the open page, beside it: its blocks in reading order with their lines, as a tree, or running text;
	// and the way through it, from one find of a search or one doubt of the model's to the next. What is pointed at here
	// is lit on the page, and the other way round, through the view's `focus`.
	import { tick, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import type { FileTreeNode } from '@ui-kit/core/file-tree';
	import { SearchInput } from '@ui-kit/core/search-input';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { ChevronDown, ChevronUp, CircleQuestionMark, Copy, Redo2, Undo2 } from '@lucide/svelte';
	import { pageText, similarIn } from '@ra-atr/document';
	import { targetOf, type PageTarget } from '@ra-atr/page-viewer';
	import { amountOf } from '#lib/amounts.ts';
	import { copy } from '#lib/clipboard.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, keyOf, PAGE_KEYS, SEARCH_KEYS, type Key } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import type { Line } from '#lib/types.ts';
	import { Along } from '#lib/ui/along.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { showTip, tip } from '#lib/ui/tips/index.ts';
	import { firstRows, Tree } from '#lib/ui/tree/index.ts';
	import BlockRow, { nameOfBlock } from './BlockRow.svelte';
	import FilterButton from './FilterButton.svelte';
	import LineRow, { nameOfLine } from './LineRow.svelte';
	import { look } from './look.svelte.ts';
	import NoText from './NoText.svelte';
	import { notesOn } from './read-notes.ts';
	import ReadNotes from './ReadNotes.svelte';
	import { remove } from './remove.ts';
	import RunningText from './RunningText.svelte';
	import SimilarWords from './SimilarWords.svelte';
	import { ALL_TEXT, askedFor } from './text-filter.ts';
	import type { ShownBlock, TextView } from './text-view.svelte.ts';
	import TextFilterPanel from './TextFilterPanel.svelte';
	import VolumeDetails from './VolumeDetails.svelte';

	let {
		volume,
		view,
		onfollow,
		onshow,
		onreshape,
	}: {
		volume: Volume;
		view: TextView;
		/** Bring what was chosen into view on the page. */
		onfollow: (target: PageTarget | null) => void;
		/** Show a block whole on the page. */
		onshow: (group: string) => void;
		/** Have its box moved and resized there; null while that cannot be done. */
		onreshape: ((group: string) => void) | null;
	} = $props();

	const filterId = $props.id();
	const page = $derived(view.page);
	const focus = $derived(view.focus);
	const status = $derived(reading.statusOf(page));
	const underWay = $derived(status === 'reading');
	const lineCount = $derived(page.groups.reduce((sum, { lineIds }) => sum + lineIds.length, 0));
	const sought = $derived(view.query.trim());
	/** What there is to say where nothing is left of the text. */
	const nothing = $derived.by(() => {
		if (!sought) return t('text.only.none');
		const similar = similarIn(sought);
		return similar?.isAsked
			? t('text.notLike', { query: similar.otherwise })
			: t('text.notFound', { query: sought });
	});
	const asText = $derived(look.textAs === 'text');
	/** Whoever read the page does not say how sure it was. */
	const isUnsaid = $derived(!underWay && view.missing === 'notSent');
	const notes = $derived(
		notesOn(page, { status, setback: reading.setbackOf(page), phase: engine.told }),
	);

	interface Row {
		block: ShownBlock;
		line?: Line;
	}
	const rowOf = (line: number): string => `line-${line}`;

	/** The names are read from the text where they are said: the tree stays the same while its lines are written. */
	const nodes = $derived(
		view.blocks.map((block): FileTreeNode<Row> => ({
			id: block.group.id,
			get name() {
				return nameOfBlock(block);
			},
			folder: true,
			data: { block },
			children: block.lines.map((line) => ({
				id: rowOf(line.id),
				get name() {
					return nameOfLine(line, view.places.get(line.id)!);
				},
				data: { block, line },
			})),
		})),
	);
	/** A page can have five hundred rows: as many as fill the list are drawn at once, the others in the next frames. */
	const AT_ONCE = 60;
	let drawn = $derived.by(() => {
		void view;
		return AT_ONCE;
	});
	$effect(() => {
		if (drawn >= view.blocks.length + view.order.length) return;
		const frame = requestAnimationFrame(() => (drawn += AT_ONCE));
		return () => cancelAnimationFrame(frame);
	});

	const open = $derived(
		Object.fromEntries(view.blocks.map(({ group }) => [group.id, !view.isFolded(group)])),
	);
	const selected = $derived(
		focus.chosenLine === null ? focus.chosenGroup : rowOf(focus.chosenLine),
	);

	function choose(id: string, part: Element | null): void {
		const target = part && targetOf(part);
		const line = view.order.find(({ line }) => rowOf(line) === id);
		if (target || !line) onfollow(view.choose(target ?? { group: id, line: null }));
		else onfollow(view.goTo(line));
	}

	function enter(id: string): void {
		const line = view.order.find(({ line }) => rowOf(line) === id);
		if (line) view.edit(line.line);
		else onshow(id);
	}

	/** Right and left go along the chosen line, with Shift by its words also where it is a table's row. */
	function onkey({ key, shiftKey }: KeyboardEvent, id: string): boolean {
		const along = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : null;
		if (along === null || id !== selected || focus.chosenLine === null) return false;
		if (along < 0 && !focus.chosenCell && !focus.chosenWord) return false;
		const next = shiftKey ? view.stepWord(along) : view.stepAlong(along);
		if (next) onfollow(next);
		return next !== null;
	}

	let tree = $state<Tree<Row>>();

	/** Remove a block. The one after it has the keyboard then, which was in the menu of the one that is gone. */
	async function removeBlock({ group }: ShownBlock): Promise<void> {
		const next = remove(view, { group: group.id, line: null });
		await tick();
		if (next) tree?.focusRow(next.group);
	}

	let list = $state<HTMLElement>();
	/** The whole panel, which is scrolled in place of the list where it is low. */
	let panel: HTMLElement;

	/** What had the keyboard is gone with what it did: this row or element has it now, or the row that is chosen. */
	async function giveBack(to?: string | HTMLElement): Promise<void> {
		await tick();
		if (document.activeElement !== document.body || view.editing !== null) return;
		if (to instanceof HTMLElement) to.focus({ preventScroll: true });
		else tree?.focusRow(to ?? selected);
	}

	/** What had the keyboard when the person last pressed something; null: a row of the list, or a button in one. */
	let holder: HTMLElement | null = document.body;

	function onpress({ type }: Event): void {
		const element = document.activeElement as HTMLElement;
		const isOfList = !!list?.contains(element) && !element.matches('input, textarea');
		holder = isOfList ? null : element;
		if (isOfList && type !== 'click') void giveBack();
	}

	/** Pressed in the panel, beside the line that is being corrected: what is pressed on stays where it is. */
	function onmousedown({ button, target }: MouseEvent): void {
		const row = list?.querySelector(`[data-line="${view.editing}"]`);
		if (button !== 0 || !panel.contains(target as Node) || row?.contains(target as Node)) return;
		view.press(row?.getBoundingClientRect().height);
	}
	$effect(() => {
		if (view.held) return;
		// The rows have moved up now, and the one that was clicked on can have gone over the edge.
		const chosen = list?.querySelector('[role=treeitem][aria-selected=true]');
		if (chosen) bringIntoView(chosen);
	});

	/** The line that is being corrected, and what the person came to it from, where they go back to then. */
	let corrected: { of: TextView; line: number; from: HTMLElement | null } | null = null;
	$effect(() => {
		const { editing } = view;
		const before = corrected;
		const { from } = before ?? { from: holder };
		corrected = editing === null ? null : { of: view, line: editing, from };
		if (!corrected && before?.of === view) void giveBack(from ?? rowOf(before.line));
	});

	/** The line that is being written, while the page is read. */
	const written = $derived(
		underWay ? page.lines.findLast(({ text, complete }) => text && !complete) : undefined,
	);
	/** The list goes along with what is written, until the person moves it elsewhere. */
	let along: Along | undefined;

	const writtenRow = (): Element | null | undefined => {
		const line = written && list?.querySelector(`[data-line="${written.id}"]`);
		return line?.closest('[role=treeitem]') ?? line;
	};

	const onscroll = ({ currentTarget }: Event): void =>
		along?.moved(currentTarget as HTMLElement, writtenRow());

	$effect(() => {
		if (!underWay) return;
		const goes = (along = new Along(untrack(() => [panel, list ?? []].flat())));
		const [of, next] = [view, untrack(() => page.lineCounter)];
		// It is read, and for the person to look through: a page from its beginning on, a region where that is in the text.
		return () => {
			goes.end();
			if (of !== view || !goes.isOn) return;
			const { chosenGroup, chosenLine } = focus;
			if (page.groups.some(({ id }) => id === chosenGroup) || view.groupOf(chosenLine)) return;
			if (reading.lastRegion(page)) {
				const isNew = (id: number) => id >= next;
				const brought = page.groups.find(({ lineIds }) => lineIds.some(isNew));
				if (!brought) return;
				// The page stays as the person has it before them. A block of its own shows there how its box is changed; of
				// one that went into the block round it, it is the first line that is chosen.
				const { id: group, lineIds } = brought;
				view.choose({ group, line: lineIds.every(isNew) ? null : lineIds.find(isNew)! });
				return;
			}
			const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
			for (const scrolled of [panel, list])
				scrolled?.scrollTo({ top: 0, behavior: isStill ? 'instant' : 'smooth' });
		};
	});
	$effect(() => {
		// Each letter that comes can make the line longer.
		const row = written?.text && writtenRow();
		if (row) along?.to(row);
	});
</script>

<!-- Before the press does anything: what it is pressed on can be gone with that. -->
<svelte:window
	onkeydowncapture={onpress}
	onkeyupcapture={onpress}
	onclickcapture={onpress}
	onmousedowncapture={onmousedown}
	onmouseupcapture={() => view.lift()}
/>

{#snippet tool(label: string, Icon: typeof Copy, onclick: () => void, key?: Key)}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={label}
		aria-keyshortcuts={key && keyOf(key)}
		{onclick}><Icon /></Button
	>
{/snippet}

<aside
	class="border-border bg-card flex h-full w-full min-w-0 flex-col overflow-hidden md:rounded-lg md:border low:overflow-y-auto"
	aria-label={t('text.label')}
	data-print="hide"
	bind:this={panel}
	{onscroll}
>
	{#if page.groups.length > 0}
		{#if notes.length > 0}
			<div class="border-border flex flex-col gap-3 border-b p-3"><ReadNotes {page} {notes} /></div>
		{/if}
		<div class="flex items-center gap-2 pt-2.5 pr-2 pl-3">
			<h2 class="text-base">{t('text.title')}</h2>
			<span class="text-muted-foreground min-w-0 flex-1 truncate text-xs tabular-nums"
				>{view.narrowed
					? t('lines.some', { n: view.order.length, total: lineCount })
					: `${amountOf('regions', page.groups.length)} · ${amountOf('lines', lineCount)}`}</span
			>
			<div class="flex shrink-0 items-center">
				{#if edits.canUndo(page) || edits.canRedo(page)}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t('undo')}
						aria-keyshortcuts={keyOf(PAGE_KEYS.undo)}
						aria-disabled={!edits.canUndo(page)}
						data-action="undo"
						onclick={() => onfollow(view.goBack('undo'))}><Undo2 /></Button
					>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t('redo')}
						aria-keyshortcuts={keyOf(PAGE_KEYS.redo)}
						aria-disabled={!edits.canRedo(page)}
						data-action="redo"
						onclick={() => onfollow(view.goBack('redo'))}><Redo2 /></Button
					>
				{/if}
				{@render tool(t('text.copy'), Copy, () => copy({ text: pageText(page) }))}
			</div>
			<ToggleGroup.Root bind:value={look.textAs} label={t('text.as')} size="sm">
				<ToggleGroup.Item value="lines">{t('text.as.lines')}</ToggleGroup.Item>
				<ToggleGroup.Item value="text">{t('text.as.text')}</ToggleGroup.Item>
			</ToggleGroup.Root>
		</div>
		<div class="flex items-center gap-1 py-2 pr-2 pl-3">
			<!-- The field keeps Escape for itself; Enter goes from find to find. -->
			<div
				class="min-w-0 flex-1"
				role="presentation"
				onkeydown={(e) => {
					const key = keyIn(SEARCH_KEYS, e);
					if (!key || e.isComposing) return;
					e.preventDefault();
					onfollow(view.step(key === 'before' ? -1 : 1));
				}}
			>
				<SearchInput
					bind:value={view.query}
					label={t('text.search')}
					clearLabel={t('search.clear')}
					{...tip(t('search.how'))}
					class="w-full"
					data-text-search
				/>
			</div>
			{#if view.finds.length > 0}
				<span
					class="text-muted-foreground shrink-0 pl-1 text-xs whitespace-nowrap tabular-nums"
					data-finds
					>{view.at < 0
						? view.finds.length
						: t('n.of', { n: view.at + 1, total: view.finds.length })}</span
				>
				{@render tool(
					t('text.find.before'),
					ChevronUp,
					() => onfollow(view.step(-1)),
					SEARCH_KEYS.before,
				)}
				{@render tool(
					t('text.find.next'),
					ChevronDown,
					() => onfollow(view.step(1)),
					SEARCH_KEYS.next,
				)}
			{/if}
			<FilterButton
				bind:open={look.filterOpen}
				disabled={view.isWritten}
				controls={filterId}
				asked={view.isWritten ? 0 : askedFor(look.only)}
				onclear={() => (look.only = ALL_TEXT)}
			/>
		</div>
		{#if look.filterOpen && !view.isWritten}
			<TextFilterPanel id={filterId} {view} {underWay} />
		{/if}
		{#if !asText && view.blocks.length > 0}
			<!-- Over the column at the end of the rows: what its figures are. -->
			<div
				class="border-border text-muted-foreground flex h-7 shrink-0 items-center justify-end border-t pr-1 text-xs"
			>
				<button
					type="button"
					class="focus-visible:ring-ring hover:text-foreground flex h-5 cursor-help items-center gap-1 rounded-sm px-1 outline-none focus-visible:ring-2"
					{...tip(isUnsaid ? t('filter.certainty.notSent') : t('text.certainty.about'))}
					data-certainty-about
					onclick={({ currentTarget }) => showTip(currentTarget)}
					>{t(isUnsaid ? 'text.certainty.missing' : 'text.certainty')}<CircleQuestionMark
						class="size-3"
					/></button
				>
			</div>
		{/if}
	{/if}

	<!-- As a tree it is moved through row by row; running text has nothing for the keyboard to stand on but itself. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class={[
			'focus-visible:ring-ring min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset low:flex-none low:overflow-visible',
			page.groups.length > 0 && 'border-border border-t',
			// The line that is written does not stand at the very edge.
			underWay && 'pb-16',
		]}
		role={asText ? 'region' : 'presentation'}
		aria-label={asText ? t('text.as.text') : undefined}
		tabindex={asText ? 0 : undefined}
		data-text-list
		bind:this={list}
		{onscroll}
		onpointerover={({ target }) => focus.point(targetOf(target))}
		onpointerleave={() => focus.point(null)}
	>
		{#if page.groups.length === 0}
			<NoText {volume} {page} {notes} />
		{:else if view.narrowed && view.blocks.length === 0}
			<Empty.Root size="sm" class="pb-2">
				<Empty.Header>
					<Empty.Title>{nothing}</Empty.Title>
				</Empty.Header>
				<Empty.Content>
					<Button variant="secondary" size="sm" onclick={() => view.showAll()}
						>{t('text.all')}</Button
					>
				</Empty.Content>
			</Empty.Root>
		{:else if asText}
			<div
				role="presentation"
				onclick={({ target }) => {
					// A drag over the text selects it, which chooses no line.
					const hit = getSelection()?.isCollapsed ? targetOf(target) : null;
					if (hit) onfollow(view.choose(hit));
				}}
			>
				<RunningText {view} />
			</div>
		{:else}
			<Tree
				bind:this={tree}
				tree={firstRows(nodes, drawn)}
				label={t('text.label')}
				expandedIds={open}
				onExpandedIdsChange={(ids) => {
					for (const [id, isOpen] of Object.entries(ids)) view.fold(id, !isOpen);
				}}
				{selected}
				onSelectedChange={choose}
				onactivate={enter}
				{onkey}
				rowClass={({ data }) =>
					data?.line ? 'scroll-mt-9' : 'border-border bg-card sticky top-0 z-10 border-b'}
			>
				{#snippet row({ node, expanded, selected, active, toggle })}
					{const { block, line } = $derived(node.data!)}
					{#if line}
						<LineRow
							{view}
							group={block.group}
							{line}
							cells={view.tables.get(block.group.id)?.cells}
							{selected}
							{active}
							{underWay}
							{onfollow}
						/>
					{:else}
						<BlockRow
							{view}
							{block}
							{expanded}
							{selected}
							{active}
							ontoggle={toggle}
							onshow={() => onshow(block.group.id)}
							onreshape={onreshape && (() => onreshape(block.group.id))}
							onremove={() => removeBlock(block)}
							onacted={() => giveBack(block.group.id)}
						/>
					{/if}
				{/snippet}
			</Tree>
		{/if}
		{#if sought && page.groups.length > 0}
			<SimilarWords bind:query={view.query} finds={view.finds.length > 0} />
		{/if}
	</div>
	<p class="sr-only" aria-live="polite">{view.said}</p>

	<VolumeDetails {volume} />
</aside>
