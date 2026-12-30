<script lang="ts">
	// What was read on the open page, beside it: its blocks in reading order with their lines, as a tree, or running text;
	// and the way through it, from one find of a search or one doubt of the model's to the next. What is pointed at here
	// is lit on the page, and the other way round, through the view's `focus`.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { pagePath } from '#lib/addresses.ts';
	import { onMount, tick, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import type { FileTreeNode } from '@ui-kit/core/file-tree';
	import { SearchInput } from '@ui-kit/core/search-input';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import {
		ChevronDown,
		ChevronUp,
		CircleQuestionMark,
		Columns2,
		Copy,
		ListOrdered,
		Maximize2,
		Minimize2,
		Redo2,
		Tag,
		TextAlignStart,
		Undo2,
		X,
	} from '@lucide/svelte';
	import { pageText, similarIn } from '@ra-atr/document';
	import { targetOf, type PageTarget } from '@ra-atr/page-viewer';
	import { amountOf } from '#lib/amounts.ts';
	import { copy } from '#lib/clipboard.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, keyOf, PAGE_KEYS, SEARCH_KEYS, type Key } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { hasPlaces } from '#lib/transcriptions/content.ts';
	import type { Line, LineGroup, Rect } from '#lib/types.ts';
	import { replace as replacing } from '#lib/search/replace.svelte.ts';
	import { Along } from '#lib/ui/along.ts';
	import { beginAtTop } from '#lib/ui/from-top.svelte.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { showTip, tip } from '#lib/ui/tips/index.ts';
	import { firstRows, Tree } from '#lib/ui/tree/index.ts';
	import BlockRow, { nameOfBlock } from './BlockRow.svelte';
	import CheckPage from './CheckPage.svelte';
	import CompareTools from './CompareTools.svelte';
	import CompareView from './CompareView.svelte';
	import { comparing } from './comparing.svelte.ts';
	import FilterButton from './FilterButton.svelte';
	import LineHead from './LineHead.svelte';
	import LineRow, { nameOfLine } from './LineRow.svelte';
	import { look } from './look.svelte.ts';
	import NoText from './NoText.svelte';
	import Pager from './Pager.svelte';
	import { notesNow } from './notes-now.svelte.ts';
	import { isOfReading } from './read-notes.ts';
	import ReadNotes from './ReadNotes.svelte';
	import { remove } from './remove.ts';
	import RunningText from './RunningText.svelte';
	import SimilarWords from './SimilarWords.svelte';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
	import TagTools from './TagTools.svelte';
	import { drawnIn, drawOver } from './drawn-words.ts';
	import { ALL_TEXT, askedFor } from './text-filter.ts';
	import type { ShownBlock, TextView } from './text-view.svelte.ts';
	import TextFilterPanel from './TextFilterPanel.svelte';
	import Versions from './Versions.svelte';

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
		onfollow: (to: PageTarget | Rect | null) => void;
		/** Show a block whole on the page. */
		onshow: (group: string) => void;
		/** Have its box moved and resized there; null while that cannot be done. */
		onreshape: ((group: string) => void) | null;
	} = $props();

	// Known before Tags is opened: what stands there depends on it.
	onMount(() => void suggestions.check());

	const WAYS = [
		{ as: 'lines', Icon: ListOrdered },
		{ as: 'text', Icon: TextAlignStart },
	] as const;

	const filterId = $props.id();
	const tagsId = `${filterId}-tags`;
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
	/** What is not known of this text, which would leave one to wonder; null where all is. */
	const unknown = $derived.by(() => {
		if (underWay || view.missing !== 'notSent') return null;
		// Of plain text even less is known, and that is why nothing is lit on the page.
		return hasPlaces(page)
			? ({ name: 'text.certainty.missing', about: 'filter.certainty.notSent' } as const)
			: ({ name: 'text.places.missing', about: 'text.places.about' } as const);
	});
	/** The row of the only region has the same figure. */
	const isSaidBelow = $derived(
		page.groups.length === 1 &&
			view.blocks.length === 1 &&
			!asText &&
			!view.isCompared &&
			(view.narrowed || !unknown),
	);
	const notes = $derived(notesNow(page));
	/** Those above its text. The others come and go by themselves, and would push it about: see `EngineNotice`. */
	const above = $derived(page.groups.length > 0 ? notes.filter((note) => !isOfReading(note)) : []);

	const { isFull } = $derived(comparing);
	/** The button that is pressed is gone then: the keyboard goes to the one for the way back. */
	async function turnComparing(isOn: boolean): Promise<void> {
		if (isOn) comparing.start();
		else comparing.end();
		await tick();
		document
			.querySelector<HTMLElement>(`[data-action="${isOn ? 'compare-end' : 'compare'}"]`)
			?.focus();
	}
	/** Give the two texts the window, or their place beside the page again. There, the button for the way back has the keyboard. */
	async function fill(isFull: boolean): Promise<void> {
		comparing.fill(isFull);
		await tick();
		document.querySelector<HTMLElement>('[data-fill]')?.focus();
	}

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

	/** One word more to tag, or one less. */
	function grow(by: 1 | -1): boolean {
		const next = view.grown(by);
		const line = next && list?.querySelector(`[data-line="${next.line}"]`);
		if (line) drawOver(line, next.text, next.words);
		return !!line;
	}

	/**
	 * Right and left go along the chosen line. With Shift they go by its words where it is a table's row; elsewhere they
	 * draw over more of them, which can be tagged then.
	 */
	function onkey({ key, shiftKey }: KeyboardEvent, id: string): boolean {
		const along = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : null;
		if (along === null || id !== selected || focus.chosenLine === null) return false;
		if (along < 0 && !focus.chosenCell && !focus.chosenWord) return false;
		if (shiftKey && look.tagsOpen && focus.chosenWord && grow(along)) return true;
		if (view.drawn.length > 0) {
			getSelection()?.removeAllRanges();
			view.drawn = [];
		}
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

	/** Write a line that is missing in a block, after its last one. */
	function writeIn({ id, lineIds }: LineGroup): void {
		const to = view.begin({ group: id, line: lineIds.at(-1) ?? null });
		if (to) onfollow(to);
	}

	/** A word that was replaced on other pages too goes back there as well: that is said beforehand. */
	const reached = (how: 'undo' | 'redo'): ReturnType<typeof tip> => {
		const others = edits.reach(page, how);
		return tip(others > 0 ? amountOf('replace.reach', others) : undefined);
	};

	function replace(): void {
		view.edit(null);
		const from = { path: pagePath(page), page: page.id };
		replacing.begin(sought, volume, from, look.only);
		void goto(resolve('/search'));
	}

	let list = $state<HTMLElement>();
	/** What is drawn over in the text can be tagged, and stays so while the person writes what their own tag is called. */
	function ondraw(): void {
		if (document.activeElement?.closest('[data-tags]')) return;
		const drawn = look.tagsOpen && list ? drawnIn(list, getSelection()) : [];
		if (drawn && (drawn.length > 0 || view.drawn.length > 0)) view.drawn = drawn;
	}
	/** The whole panel, which is scrolled in place of the list where it is low. */
	let panel: HTMLElement;

	beginAtTop(
		() => page,
		() => [panel, list],
	);

	/** What had the keyboard is gone with what it did: this row or element has it now, or the row that is chosen. */
	async function giveBack(to?: string | HTMLElement): Promise<void> {
		await tick();
		if (document.activeElement !== document.body || view.editing !== null) return;
		// An item of a menu is gone with its menu.
		if (to instanceof HTMLElement && to.isConnected) to.focus({ preventScroll: true });
		else tree?.focusRow(typeof to === 'string' ? to : selected);
	}

	/** What had the keyboard when the person last pressed something; null: a row of the list, or a button in one. */
	let holder: HTMLElement | null = document.body;

	function onpress(e: Event): void {
		const element = document.activeElement as HTMLElement;
		const isOfList = !!list?.contains(element) && !element.matches('input, textarea');
		holder = isOfList ? null : element;
		// Tab takes the keyboard out of the page after its last button: it is not to be brought back then.
		const isTab = e instanceof KeyboardEvent && e.key === 'Tab';
		if (isOfList && e.type !== 'click' && !isTab) void giveBack();
	}

	/** Pressed in the panel, beside the line that is being corrected: what is pressed on stays where it is. */
	function onmousedown({ button, target }: MouseEvent): void {
		const row = panel.querySelector(`[data-line="${view.editing}"]`);
		if (button !== 0 || !panel.contains(target as Node) || row?.contains(target as Node)) return;
		view.press(row?.getBoundingClientRect().height);
	}
	$effect(() => {
		if (view.held) return;
		// The rows have moved up now, and the one that was clicked on can have gone over the edge.
		const chosen = list?.querySelector('[role=treeitem][aria-selected=true]');
		if (chosen) bringIntoView(chosen);
	});

	$effect(() => {
		if (view.changes === 0) return;
		untrack(() => {
			const { chosenGroup, chosenLine } = focus;
			if (tree) return selected && tree.showRow(selected);
			const part =
				chosenLine === null ? `[data-block="${chosenGroup}"]` : `[data-line="${chosenLine}"]`;
			const element = list?.querySelector(part);
			if (element) bringIntoView(element);
		});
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

<svelte:document onselectionchange={ondraw} />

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
	class="border-border bg-card @container/text flex h-full w-full min-w-0 flex-col overflow-hidden md:rounded-lg md:border low:overflow-y-auto"
	aria-label={t('text.label')}
	data-print="hide"
	bind:this={panel}
	{onscroll}
>
	{#if above.length > 0}
		<div class="border-border flex flex-col gap-3 border-b p-3">
			<ReadNotes {page} notes={above} />
		</div>
	{/if}
	{#if page.groups.length > 0 || isFull}
		<div
			class={[
				'flex items-center gap-2 pt-2.5 pr-2 pl-3',
				view.isCompared && 'pb-2.5',
				isFull && '@max-lg/text:flex-wrap',
			]}
		>
			<h2 class="sr-only">{t('text.title')}</h2>
			{#if isFull && volume.pages.length > 1}
				<!-- The tools that it stands among otherwise are not shown. -->
				<Pager {volume} {page} />
			{/if}
			<div
				class={[
					'flex min-w-0 flex-1 items-center',
					isFull && '@max-lg/text:order-last @max-lg/text:basis-full',
				]}
			>
				{#if view.isCompared && comparing.otherOf(page)}
					<CompareTools {view} {onfollow} />
				{:else if page.groups.length > 0}
					<!-- How much there is gives way where it does not fit: it wraps, and only the first row is seen. What is left
					     out, or not known, stays. The buttons' rings need the room around. -->
					<div
						class={[
							'-m-1 flex h-9 min-w-0 flex-1 items-center gap-x-2 gap-y-2 overflow-hidden p-1',
							!view.narrowed && !unknown && 'flex-wrap',
						]}
					>
						<Versions {page} />
						<!-- It is of the versions, not a way to show this one. -->
						{#if !view.isCompared}
							<Button
								variant="ghost"
								size="sm"
								class="shrink-0"
								disabled={view.isWritten}
								{...tip(t('compare.about'))}
								data-action="compare"
								onclick={() => turnComparing(true)}
								><Columns2 data-icon="inline-start" />{t('version.compare')}</Button
							>
						{/if}
						{#if !isSaidBelow}{@render amount()}{/if}
					</div>
				{/if}
			</div>
			<div class="ml-auto flex shrink-0 items-center">
				{#if edits.canUndo(page) || edits.canRedo(page)}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t('undo')}
						aria-keyshortcuts={keyOf(PAGE_KEYS.undo)}
						aria-disabled={!edits.canUndo(page)}
						{...reached('undo')}
						data-action="undo"
						onclick={() => onfollow(view.goBack('undo'))}><Undo2 /></Button
					>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t('redo')}
						aria-keyshortcuts={keyOf(PAGE_KEYS.redo)}
						aria-disabled={!edits.canRedo(page)}
						{...reached('redo')}
						data-action="redo"
						onclick={() => onfollow(view.goBack('redo'))}><Redo2 /></Button
					>
				{/if}
				{#if !view.isCompared}
					{@render tool(t('text.copy'), Copy, () => copy({ text: pageText(page) }))}
				{/if}
			</div>
			{#if isFull}
				<Button
					variant="secondary"
					size="sm"
					class="@max-3xl/text:w-7 @max-3xl/text:px-0"
					aria-keyshortcuts={keyOf(PAGE_KEYS.leave)}
					data-action="leave-full"
					data-fill
					onclick={() => fill(false)}
					><Minimize2 /><span class="@max-3xl/text:sr-only">{t('compare.full.leave')}</span></Button
				>
			{:else}
				{#if view.isCompared}
					<Button
						variant="secondary"
						size="sm"
						data-action="compare-end"
						onclick={() => turnComparing(false)}
						><X data-icon="inline-start" />{t('compare.end')}</Button
					>
				{:else}
					<ToggleGroup.Root bind:value={look.textAs} label={t('text.as')} size="sm">
						{#each WAYS as { as, Icon } (as)}
							<ToggleGroup.Item
								value={as}
								class="@max-xl/text:w-7 @max-xl/text:px-0"
								{...tip(t(`text.as.${as}.about`))}
								data-text-as={as}
								><Icon class="size-3.5 @xl/text:hidden" /><span class="@max-xl/text:sr-only"
									>{t(`text.as.${as}`)}</span
								></ToggleGroup.Item
							>
						{/each}
					</ToggleGroup.Root>
				{/if}
				{#if view.compared}
					<Button
						variant="ghost"
						size="icon-sm"
						class="-ml-1"
						aria-label={t('compare.full')}
						aria-keyshortcuts={keyOf(PAGE_KEYS.compareFull)}
						data-action="compare-full"
						data-fill
						onclick={() => fill(true)}><Maximize2 /></Button
					>
				{/if}
			{/if}
		</div>
	{/if}
	{#if view.isCompared && page.groups.length > 0}
		<CompareView {view} {onfollow} />
	{:else}
		{@render readText()}
	{/if}
	<p class="sr-only" aria-live="polite">{view.said}</p>
</aside>

{#snippet amount()}
	{#if !view.narrowed && unknown}
		<button
			type="button"
			class="text-muted-foreground focus-visible:ring-ring hover:text-foreground flex h-7 shrink-0 cursor-help items-center gap-1 rounded-sm px-1 text-xs outline-none focus-visible:ring-2"
			{...tip(t(unknown.about))}
			data-text-unknown
			onclick={({ currentTarget }) => showTip(currentTarget)}
			>{t(unknown.name)}<CircleQuestionMark class="size-3" /></button
		>
	{:else}
		<span class="text-muted-foreground shrink-0 px-1 text-xs tabular-nums" data-text-amount
			>{view.narrowed
				? t('lines.some', { n: view.asked, total: lineCount })
				: `${amountOf('regions', page.groups.length)} · ${amountOf('lines', lineCount)}`}</span
		>
	{/if}
{/snippet}

{#snippet readText()}
	{#if page.groups.length > 0}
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
					class={[
						'text-muted-foreground shrink-0 pl-1 text-xs whitespace-nowrap tabular-nums',
						// The regions' rows say how many lines the filter leaves, and the field needs the room.
						view.at < 0 && !sought && '@max-lg/text:sr-only',
					]}
					data-finds
					>{view.at < 0
						? sought
							? view.finds.length
							: amountOf('replace.places', view.finds.length)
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
				bind:open={() => look.filterOpen && !view.isWritten, (isOpen) => (look.filterOpen = isOpen)}
				disabled={view.isWritten}
				controls={filterId}
				asked={view.isWritten ? 0 : askedFor(look.only)}
				onclear={() => (look.only = ALL_TEXT)}
			/>
			<Button
				variant="ghost"
				size="sm"
				class={look.tagsOpen && !view.isWritten ? CHOSEN : ''}
				aria-expanded={look.tagsOpen && !view.isWritten}
				aria-controls={look.tagsOpen ? tagsId : undefined}
				aria-keyshortcuts={keyOf(PAGE_KEYS.tags)}
				disabled={view.isWritten}
				data-action="tags"
				onclick={() => (look.tagsOpen = !look.tagsOpen)}
				><Tag data-icon="inline-start" />{t('tags')}</Button
			>
		</div>
		{#if look.filterOpen && !view.isWritten}
			<TextFilterPanel id={filterId} {view} {underWay} />
		{/if}
		{#if look.tagsOpen && !view.isWritten}
			<TagTools id={tagsId} {volume} {view} {onfollow} />
		{/if}
	{/if}

	{#if view.canSort && !asText}<LineHead {view} />{/if}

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
					<SimilarWords bind:query={view.query} finds={false}>
						<Button variant="secondary" size="sm" onclick={() => view.showAll()}
							>{t('text.all')}</Button
						>
					</SimilarWords>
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
					data?.line
						? `scroll-mt-9 ${sought ? 'scroll-mb-20' : ''}`
						: 'border-border bg-card sticky top-0 z-10 border-b'}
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
							{onfollow}
							onshow={() => onshow(block.group.id)}
							onwrite={view.canWriteIn(block.group.id) ? () => writeIn(block.group) : null}
							onreshape={onreshape && (() => onreshape(block.group.id))}
							onremove={() => removeBlock(block)}
							onacted={() => giveBack(block.group.id)}
						/>
					{/if}
				{/snippet}
			</Tree>
		{/if}
		{#if page.groups.length > 0 && !view.narrowed}<CheckPage {page} />{/if}
		{#if sought && view.finds.length > 0}
			<!-- Behind the last find, and at the lower edge while there are more of them than fit. -->
			<SimilarWords
				bind:query={view.query}
				finds
				class="bg-card border-border sticky bottom-0 z-10 border-t"
			>
				{#if !view.isWritten}
					<Button
						variant="secondary"
						size="sm"
						{...tip(t('replace.open.how'))}
						onclick={replace}
						data-action="replace-open">{t('replace.open')}</Button
					>
				{/if}
			</SimilarWords>
		{/if}
	</div>
{/snippet}
