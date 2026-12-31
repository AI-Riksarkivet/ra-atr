<script lang="ts">
	// A volume's pages side by side: what was read on each, which are left, and where a word was found. Pages picked
	// here are read or exported together.
	import { flushSync, tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { beforeNavigate } from '$app/navigation';
	import { Button } from '@ui-kit/core/button';
	import * as Empty from '@ui-kit/core/empty';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { StateStrip } from '@ui-kit/core/state-strip';
	import { Crop, Download, ScanText, Tag } from '@lucide/svelte';
	import { amountOf, partOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { GALLERY_KEYS, isCovered, keyIn, takesKeys } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { scanName, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { byScan, tellShape, usualShape } from '#lib/scans/pages.ts';
	import { scans } from '#lib/scans/scans.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { Glide } from '#lib/ui/glide.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import { opensAside } from '#lib/ui/opens.ts';
	import { holds, isOpen } from '#lib/ui/range-filter/index.ts';
	import { isArrangeable } from './arrangeable.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import ExportDialog from './ExportDialog.svelte';
	import FilterButton from './FilterButton.svelte';
	import GalleryFilter from './GalleryFilter.svelte';
	import GalleryLook from './GalleryLook.svelte';
	import GalleryTags from './GalleryTags.svelte';
	import { choicesFor, layoutOf, nextTo } from './gallery-layout.ts';
	import { inOrder, PAGE_ORDERS } from './gallery-sort.ts';
	import { galleryOf, RESULTS } from './gallery-state.svelte.ts';
	import { look } from './look.svelte.ts';
	import { NOTE, PageFacts } from './page-facts.svelte.ts';
	import { TONES } from './PageMark.svelte';
	import { stepFrom } from './page-steps.ts';
	import { downloadFirst, readPages, volumeLabel } from './read.ts';
	import { isWithin, leaveGallery } from './round.ts';
	import ScanArranger from './ScanArranger.svelte';
	import ScansMenu from './ScansMenu.svelte';
	import ScanTile from './ScanTile.svelte';
	import SimilarWords from './SimilarWords.svelte';
	import { newScans } from './new-scans.svelte.ts';
	import NewScansMenu from './NewScansMenu.svelte';
	import SortMenu from './SortMenu.svelte';
	import TurnBack from './TurnBack.svelte';
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
	import { PLATE } from '#lib/ui/plate.ts';
	import StopIcon from '#lib/ui/StopIcon.svelte';

	let { volume }: { volume: Volume } = $props();

	const filterId = $props.id();
	const tagsId = `${filterId}-tags`;
	const gallery = $derived(galleryOf(volume));
	$effect(() => gallery.keep(volume));
	let exporting = $state(false);
	/** The scans that are being cut or cropped, over the gallery, by their first pages. */
	let arranging = $state.raw<readonly ImageDocument[] | null>(null);
	let arrangeButton = $state<HTMLElement | null>(null);
	let list = $state<HTMLElement>();
	/** The field for a word goes from the bar into the filter's column. For a moment both are there. */
	const fields = $state<{ bar: HTMLElement | null; column: HTMLElement | null }>({
		bar: null,
		column: null,
	});
	const searchField = $derived(look.galleryFilter ? fields.column : fields.bar);

	const wanted = $derived(gallery.query.trim());
	/** They stay when other pages come and go: they come in their hundreds while a folder's scans are cut. */
	const known = new WeakMap<ImageDocument, PageFacts>();
	const facts = $derived(volume.pages.map(factsOf));
	const states = $derived(
		RESULTS.map((value) => ({
			value,
			label: t(`page.status.${value}`),
			count: facts.filter(({ result }) => result === value).length,
			tone: TONES[value],
		})).filter(({ value, count }) => count > 0 || gallery.show.includes(value)),
	);
	/** On how many pages there is a block of each kind. */
	const kinds = $derived.by(() => {
		const on = new Map<string, number>();
		for (const each of facts) for (const kind of each.kinds) on.set(kind, (on.get(kind) ?? 0) + 1);
		return on;
	});
	/** By notes in the margin only where there are any. */
	const orders = $derived(
		PAGE_ORDERS.filter((by) => by !== 'notes' || gallery.sort.by === by || kinds.has(NOTE)),
	);
	/** On how many pages there is a tag of each kind, or one is suggested. */
	const tags = $derived.by(() => {
		const on = new Map<string, number>();
		for (const each of facts)
			for (const kind of each.tags.keys()) on.set(kind, (on.get(kind) ?? 0) + 1);
		return on;
	});
	/** On how many pages there is a table that is to be checked. */
	const toCheck = $derived(facts.filter(({ doubtfulTable }) => doubtfulTable).length);
	/** The pages that are asked for by what their reading has come to, by what is on them, and by the search. */
	const found = $derived(
		facts.filter(
			(each) =>
				(gallery.show.length === 0 || gallery.show.some((result) => result === each.result)) &&
				(gallery.kinds.length === 0 || gallery.kinds.some((kind) => each.kinds.has(kind))) &&
				(gallery.tags.length === 0 || gallery.tags.some((kind) => each.tags.has(kind))) &&
				(!gallery.toCheck || each.doubtfulTable !== null) &&
				(!wanted ||
					String(each.pageNumber) === wanted ||
					each.isCalled(wanted) ||
					each.text.has(wanted)),
		),
	);
	/** Each of those that the other ranges let through. */
	const spread = $derived({
		certainty: figures(within('certainty'), 'certainty'),
		unsure: figures(within('unsure'), 'unsure'),
		length: figures(within('length'), 'length'),
		regions: figures(within('regions'), 'regions'),
	});
	const whole = $derived({
		certainty: figures(facts, 'certainty'),
		unsure: figures(facts, 'unsure'),
		length: figures(facts, 'length'),
		regions: figures(facts, 'regions'),
	});
	/** Why no page says how sure the model was. */
	const missing = $derived.by(() => {
		if (facts.some(({ certainty }) => certainty !== null)) return null;
		return facts.some(({ length }) => length !== null) ? 'notSent' : 'unread';
	});
	/** What says where a tile is goes through it: they glide there. */
	const glide = new Glide(() => list?.parentElement);
	/** The tiles, one a scan. */
	const cells = $derived(glide.to(inOrder(byScan(within()), gallery.sort)));
	const isFiltering = $derived(glide.to(look.galleryFilter));
	const shown = $derived(cells.flat());
	const pages = $derived(shown.map(({ page }) => page));
	const chosen = $derived(gallery.pickedOf(volume.pages));
	const chosenScans = $derived(
		byScan(volume.pages).flatMap((scan) =>
			scan.some((page) => chosen.includes(page)) ? scan[0] : [],
		),
	);
	const arrangePicked = $derived(t('gallery.arrangePicked', { n: chosenScans.length }));
	const exportPicked = $derived(t('gallery.exportPicked', { n: chosen.length }));
	const hidden = $derived(gallery.hidden(volume.pages, pages));
	const unread = $derived(reading.unread(volume.pages).length);
	/** Of the picked pages: those to read, and those that would be read again. */
	const fresh = $derived(reading.unread(chosen, true));
	const again = $derived(
		chosen.filter((page) => !reading.isAsked(page) && reading.readIn([page]) > 0),
	);
	const download = $derived.by(() => {
		const size = downloadFirst();
		return size ? tip(t('read.loads', { size })) : {};
	});
	/** The search has found something in a text, not only a page's number: then all the tiles have room for that. */
	const finds = $derived(wanted !== '' && shown.some(({ text }) => text.has(wanted)));
	/** All that is left of the volume is asked for: the button that did it stops it. */
	const stops = $derived(unread === 0 && volume.pages.some((page) => reading.isAsked(page)));

	/** A word that was replaced on several pages is taken back here as well, and replaced again. */
	const back = $derived(edits.togetherIn(volume.id, 'undo'));
	const forth = $derived(edits.togetherIn(volume.id, 'redo'));

	/**
	 * Those that the ranges let through, whatever is asked of `but`. Unless a range is set, what it is about is not worked
	 * out for the whole volume.
	 */
	function within(but?: keyof typeof gallery.ranges): PageFacts[] {
		const set = (['certainty', 'unsure', 'length', 'regions'] as const).filter(
			(what) => what !== but && !isOpen(gallery.ranges[what]),
		);
		return found.filter((each) => set.every((what) => holds(gallery.ranges[what], each[what])));
	}

	/** What is known of these pages in this respect. */
	function figures(of: readonly PageFacts[], what: keyof typeof gallery.ranges): number[] {
		return of.flatMap((each) => each[what] ?? []);
	}

	function factsOf(page: ImageDocument): PageFacts {
		const facts = known.get(page) ?? new PageFacts(page);
		known.set(page, facts);
		return facts;
	}

	async function readPicked(pages: readonly ImageDocument[]): Promise<void> {
		if (await readPages(pages, true)) gallery.letGo();
	}

	// From the page that is opened now it goes on in this order.
	beforeNavigate(({ to }) => leaveGallery(volume, isWithin(volume, to) ? pages : []));

	/** The page that a person comes back from. */
	const last = $derived(opened.lastOf(volume));
	$effect(() => {
		const open = volume;
		untrack(() => opened.remember(open));
	});

	// A folder's scans are made into their pages while the person looks round. An archive is asked only for what is seen.
	const here = $derived(
		volume.kind === 'files' ? byScan(volume.pages).filter(([{ thumbUrl }]) => thumbUrl).length : 0,
	);
	$effect(() => {
		void scans.automatic;
		if (here > 0) untrack(() => scans.seeAhead(volume));
	});

	// One that was picked before it was cut was picked with both of its pages.
	$effect(() => {
		for (const [first, right] of byScan(volume.pages)) if (right) gallery.wasCut(first, right);
	});

	async function arranged([{ id }, ...others]: readonly ImageDocument[]): Promise<void> {
		arranging = null;
		await tick();
		if (others.length > 0) arrangeButton?.focus();
		else list?.querySelector<HTMLElement>(`[data-arrange="${CSS.escape(id)}"]`)?.focus();
	}

	/**
	 * The tiles that are made when they come near, but for as many around the first that a person sees. They go again when
	 * they are far away: each letter that is searched for goes through all of those that there are.
	 */
	const near = new Near();
	const AT_FIRST = 24;
	const start = $derived(
		Math.max(0, last ? cells.findIndex((cell) => cell.some((of) => of.page === last)) : 0),
	);

	/** How wide the scans are for their height, once enough of them are known: with each one more it could be another. */
	let settled = $state<number | null>(null);
	const shape = $derived(settled ?? usualShape(byScan(volume.pages)));
	$effect(() => {
		if (settled === null && tellShape(volume.pages)) settled = shape;
	});

	/** The size of what scrolls. */
	let [width, height] = $state([0, 0]);
	const view = $derived({
		width,
		height,
		rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
	});
	/** Of the whole volume, also while a search hides some: the pictures do not change their size with each letter. */
	const howMany = $derived(byScan(volume.pages).length);
	const layout = $derived(
		glide.to(
			layoutOf(view, {
				columns: look.columns,
				shape,
				scans: howMany,
				named: !!volume.pages[0] && scanName(volume.pages[0], volume) !== undefined,
				// Also before there is any: the rows are not to move when the first one comes.
				tagged: gallery.tagsOpen || tags.size > 0,
				finds,
			}),
		),
	);

	/** The first scan in view, and how far down the list was for it. It is the same one until the person scrolls. */
	let held: { row: HTMLElement; at: number } | null = null;

	// Another number of columns, or another size of the window: what a person looks at stays where it is.
	$effect.pre(() => {
		void [layout.columns, layout.height];
		untrack(() => void hold());
	});

	/** The scan that is the first in view, with at least half of it. */
	function firstInView(list: HTMLElement): HTMLElement | undefined {
		const { top } = list.parentElement!.getBoundingClientRect();
		return ([...list.children] as HTMLElement[]).find((row) => {
			const box = row.getBoundingClientRect();
			return (box.top + box.bottom) / 2 > top;
		});
	}

	function isInView(row: HTMLElement): boolean {
		const [box, view] = [row, list!.parentElement!].map((of) => of.getBoundingClientRect());
		return box.bottom > view.top && box.top < view.bottom;
	}

	/** To be called before the tiles get their other size. */
	async function hold(): Promise<void> {
		const around = list?.parentElement;
		if (!list || !around) return;
		if (held?.at !== around.scrollTop || !held.row.isConnected) {
			const row = firstInView(list);
			held = row ? { row, at: 0 } : null;
		}
		const first = held;
		await Promise.resolve();
		if (!first?.row.isConnected) return;
		bringIntoView(first.row, 'start');
		first.at = around.scrollTop;
	}

	/** Where the keyboard was last. All the tiles are one stop for the Tab key: this page's. */
	let at = $state<string>();
	const tabStop = $derived(
		[at, last?.id].find((id) => pages.some((page) => page.id === id)) ?? pages[0]?.id,
	);
	/** However far from the view its scan is, the tile is made: without one the Tab key would go past them all. */
	const stopsAt = $derived(cells.find((cell) => cell.some(({ page }) => page.id === tabStop)));

	const linkTo = (id = ''): HTMLElement | null | undefined =>
		list?.querySelector<HTMLElement>(
			`[data-tile="${CSS.escape(id.slice(volume.id.length + 1))}"] > a`,
		);

	/** A tile that is pressed is the stop, too. */
	function onfocusin({ target }: FocusEvent): void {
		const { tile } = (target as Element).closest<HTMLElement>('[data-tile]')?.dataset ?? {};
		if (tile) at = `${volume.id}/${tile}`;
	}

	/** Who comes back from a page goes on from it with the keys, unless they are somewhere else by now. */
	const comeBack: Attachment = () =>
		untrack(() => {
			if (last && document.activeElement === document.body)
				linkTo(tabStop)?.focus({ preventScroll: true });
		});

	/** `top`: where in the window it is to stand, if it can. */
	function goTo({ id }: ImageDocument, top?: number): void {
		at = id;
		// Before the next key comes: Enter and Space are for the page that the keyboard is on by then.
		flushSync();
		const link = linkTo(id);
		const row = link?.closest('li');
		if (!link || !row) return;
		if (top !== undefined) list!.parentElement!.scrollTop += row.getBoundingClientRect().top - top;
		bringIntoView(row);
		link.focus({ preventScroll: true });
	}

	/** With an arrow key, Home or End, or by a screen, in which the next page then stands where this one did. */
	function go(key: string): void {
		if (!list) return;
		const isOn = list.contains(document.activeElement);
		let row: HTMLElement | null | undefined = linkTo(tabStop)?.closest('li');
		// Who has scrolled away from it goes on from what they see.
		if (!isOn && !(row && isInView(row))) {
			row = firstInView(list);
			at = row?.dataset.scan;
		}
		const page = pages.find(({ id }) => id === tabStop);
		if (!row || !page) return;
		// The first arrow only shows where the keyboard is.
		if (!isOn && key.startsWith('Arrow')) return goTo(page);
		const scans = cells.map((cell) => cell.map(({ page }) => page));
		const rows = Math.max(1, Math.floor(height / layout.height));
		const to = stepFrom(scans, page, key, layout.columns, rows);
		if (to) goTo(to, key.startsWith('Page') ? row.getBoundingClientRect().top : undefined);
	}

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || arranging) return;
		if (e.target === searchField && e.key === 'Enter' && !e.isComposing) {
			e.preventDefault();
			if (pages[0]) goTo(pages[0]);
		}
		if (takesKeys(e.target)) return;
		const key = keyIn(GALLERY_KEYS, e);
		if (key && act(key, e)) e.preventDefault();
	}

	/** Says whether the key was for the gallery. */
	function act(key: keyof typeof GALLERY_KEYS, { key: pressed, target }: KeyboardEvent): boolean {
		switch (key) {
			case 'open':
				return false;
			case 'pick':
			case 'pickRow': {
				const page = pages.find(({ id }) => id === tabStop);
				// A button has this key for itself.
				if (!page || target !== linkTo(tabStop)) return false;
				pick(page, key === 'pickRow');
				return true;
			}
			case 'pickAll':
				gallery.pick(pages);
				return true;
			case 'unpick':
				if (chosen.length === 0 || isCovered()) return false;
				gallery.letGo();
				return true;
			case 'search':
				searchField?.focus();
				return true;
			case 'undo':
			case 'redo':
				return turn(key);
			case 'larger':
			case 'smaller':
				look.columns = nextTo(layout.columns, key === 'larger', choicesFor(view));
				return true;
			case 'fit':
				look.columns = null;
				return true;
			default:
				go(pressed);
				return true;
		}
	}

	/** Says whether there was anything to take back, or to make again. */
	function turn(how: 'undo' | 'redo'): boolean {
		const of = how === 'undo' ? back : forth;
		if (of) edits.turn(how, of);
		return of !== undefined;
	}

	function pick(page: ImageDocument, row: boolean): void {
		const { picked, from } = gallery;
		const [a, b] = [from, page.id].map((id) => pages.findIndex((each) => each.id === id));
		if (row && a >= 0) gallery.pick(pages.slice(Math.min(a, b), Math.max(a, b) + 1));
		else if (picked.has(page.id)) gallery.letGo([page]);
		else gallery.pick([page]);
		gallery.from = page.id;
	}
</script>

<svelte:window {onkeydown} />

<!-- It stands on top of the filter's column while that is open, and else in the bar. -->
{#snippet showAll()}
	<Button variant="secondary" size="sm" onclick={() => gallery.showAll()}
		>{t('filter.clear')}</Button
	>
{/snippet}
{#snippet field(where: keyof typeof fields)}
	<SearchInput
		bind:ref={fields[where]}
		bind:value={gallery.query}
		label={t('gallery.search')}
		clearLabel={t('search.clear')}
		{...tip(t('search.how'))}
		class={where === 'column' ? 'w-full' : undefined}
	/>
{/snippet}

<div class="relative flex min-h-0 flex-1 flex-col">
	<div class="flex min-h-0 flex-1" inert={arranging !== null} data-gallery>
		<h1 class="sr-only">{titleOf(volume)}</h1>
		{#if isFiltering}
			<!-- While it closes it lies over the pages, which have its room already. -->
			<div
				class="relative z-10 flex shrink-0 [&[inert]]:absolute [&[inert]]:inset-y-0 [&[inert]]:left-0"
				transition:opensAside
			>
				<GalleryFilter
					id={filterId}
					{gallery}
					{states}
					{kinds}
					{tags}
					{toCheck}
					{missing}
					{spread}
					{whole}
				>
					{#snippet search()}{@render field('column')}{/snippet}
				</GalleryFilter>
			</div>
		{/if}
		<div class="relative flex min-w-0 flex-1 flex-col">
			<div
				class="border-sidebar-border bg-sidebar flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-2 py-1"
				role="toolbar"
				aria-label={t('gallery.tools')}
			>
				{#if !look.galleryFilter}{@render field('bar')}{/if}
				<FilterButton
					bind:open={look.galleryFilter}
					controls={filterId}
					asked={gallery.show.length +
						Object.values(gallery.ranges).filter((range) => !isOpen(range)).length +
						gallery.kinds.length +
						gallery.tags.length +
						Number(gallery.toCheck)}
					onclear={() => gallery.clearFilter()}
				/>
				<Button
					variant="ghost"
					size="sm"
					class={gallery.tagsOpen ? CHOSEN : ''}
					aria-expanded={gallery.tagsOpen}
					aria-controls={gallery.tagsOpen ? tagsId : undefined}
					{...tip(t('gallery.tags.how'))}
					onclick={() => (gallery.tagsOpen = !gallery.tagsOpen)}
					data-action="tags"><Tag data-icon="inline-start" />{t('tags')}</Button
				>
				<SortMenu {orders} bind:sort={gallery.sort} />
				{#if newScans.canRead(volume)}<NewScansMenu {volume} />{/if}
				{#if states.length > 1 && !look.galleryFilter}
					<StateStrip
						items={states}
						bind:pressed={
							() => [...gallery.show],
							(show) => (gallery.show = RESULTS.filter((r) => show.includes(r)))
						}
						label={t('gallery.show')}
						size="sm"
						class="max-sm:[&_button]:gap-1.5 max-sm:[&_button]:px-1.5"
					/>
				{/if}
				{#if pages.length < volume.pages.length}
					<span class="text-muted-foreground text-xs tabular-nums" data-gallery-count
						>{partOf('pages', pages.length, volume.pages.length)}</span
					>
				{/if}
				<!-- On a phone a row of its own, in which the buttons come first and the scans have what is left. -->
				<div class="flex items-center gap-2 max-sm:w-full sm:contents">
					{#if reading.pages.length > 0 && chosen.length === 0}
						<!-- The app's header says it where there is room. -->
						<p class="text-muted-foreground min-w-0 pl-1.5 text-xs tabular-nums sm:hidden">
							{reading.howFar}
						</p>
					{/if}
					<div
						class={[
							'min-w-0 sm:contents',
							(chosen.length > 0 || reading.pages.length > 0) && 'max-sm:hidden',
						]}
					>
						<ScansMenu {volume} />
					</div>
					<div
						class={[
							'ml-auto flex flex-wrap items-center gap-2 max-sm:justify-end',
							chosen.length === 0 && 'shrink-0',
						]}
					>
						<TurnBack canUndo={!!back} canRedo={!!forth} onturn={turn} />
						<GalleryLook
							now={layout.columns}
							choices={choicesFor(view)}
							onchoose={(columns) => (look.columns = columns)}
						/>
						{#if unread > 0 || stops}
							<Button
								variant={reading.busy || chosen.length > 0 ? 'secondary' : 'default'}
								size="sm"
								{...stops ? {} : download}
								onclick={({ detail }: MouseEvent) => {
									if (!stops) void readPages(reading.unread(volume.pages));
									// The second click of two that were meant for the reading.
									else if (detail < 2) reading.stop();
								}}
								data-action={stops ? 'stop' : 'read-volume'}
							>
								{#if stops}
									<StopIcon data-icon="inline-start" />{t('read.stop')}
								{:else}
									<ScanText data-icon="inline-start" />
									{volumeLabel(volume.pages)}
								{/if}
							</Button>
						{/if}
						<Button
							variant="secondary"
							size="sm"
							disabled={volume.pages.length === 0}
							onclick={() => (exporting = true)}
							data-action="export"
							><Download data-icon="inline-start" /><span class="max-sm:sr-only">{t('export')}</span
							></Button
						>
					</div>
				</div>
			</div>
			{#if gallery.tagsOpen}<GalleryTags id={tagsId} {volume} picked={chosen} />{/if}

			<!-- The room for a scroll bar is kept: the pictures would grow without one, and it would come and go. -->
			<div class="relative flex min-h-0 flex-1 flex-col">
				<DriftingInk />
				<div
					class="relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
					bind:clientWidth={width}
					bind:clientHeight={height}
				>
					{#if volume.pages.length === 0}
						<Empty.Root class={[PLATE, 'mt-12']}>
							<Empty.Header>
								<Empty.Title>{t('newScans.none')}</Empty.Title>
								<Empty.Description
									>{t(
										newScans.of(volume) ? 'newScans.none.on' : 'newScans.none.how',
									)}</Empty.Description
								>
							</Empty.Header>
						</Empty.Root>
					{:else if pages.length === 0}
						<Empty.Root class={[PLATE, 'mt-12']}>
							<Empty.Header>
								<Empty.Title>{t('gallery.none')}</Empty.Title>
							</Empty.Header>
							{#if wanted}
								<SimilarWords bind:query={gallery.query} {finds} children={showAll} />
							{:else}{@render showAll()}{/if}
						</Empty.Root>
					{:else if width > 0}
						<!-- The page that a person comes back from is brought into view as its tile is made: by then, the others must
				have their size. All rows are equally high: one whose tiles are not made yet has the height that it will have. -->
						<ul
							class={['grid gap-3 p-3', chosen.length > 0 && 'pb-16']}
							style:grid-template-columns="repeat({layout.columns}, minmax(0, 1fr))"
							style:grid-auto-rows="{layout.height}px"
							style:max-width="{layout.width}px"
							style:--rows={layout.rows.map((high) => `${high}px`).join(' ')}
							aria-label={t('strip.label')}
							bind:this={list}
							{onfocusin}
							{@attach comeBack}
						>
							{#each cells as cell, i (cell[0].page.id)}
								<li
									class={[
										'group/scan @container/scan relative isolate grid scroll-my-3 grid-rows-(--rows) [content-visibility:auto]',
										cell.length > 1 && 'grid-cols-2',
									]}
									data-scan={cell[0].page.id}
									data-glides={cell[0].page.id}
									{@attach near.row}
								>
									{#if near.isHere(cell[0].page.id) || Math.abs(i - start) < AT_FIRST || cell === stopsAt}
										<ScanTile
											facts={cell}
											name={scanName(cell[0].page, volume)}
											high={near.isHere(cell[0].page.id) ? layout.picture.height : 0}
											{finds}
											sortedBy={gallery.sort.by}
											query={wanted}
											{last}
											{tabStop}
											picked={gallery.picked}
											picking={chosen.length > 0}
											onpick={pick}
											onarrange={() => (arranging = [cell[0].page])}
										/>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
					{#if pages.length > 0}<SimilarWords bind:query={gallery.query} {finds} />{/if}
				</div>
			</div>
			{#if chosen.length > 0}
				<!-- It lies over the pages: in the bar above it would move them all. -->
				<div
					class="border-border bg-popover text-popover-foreground absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-md border py-1.5 pr-1.5 pl-3 whitespace-nowrap shadow-md"
					role="toolbar"
					aria-label={amountOf('gallery.picked', chosen.length)}
					data-picked
				>
					<span class="text-sm tabular-nums">{amountOf('gallery.picked', chosen.length)}</span>
					{#if hidden > 0}
						<Button
							variant="link"
							size="sm"
							class="px-0"
							{...tip(t('gallery.hidden.about'))}
							onclick={() => gallery.showAll()}
							data-action="show-picked">{amountOf('gallery.hidden', hidden)}</Button
						>
					{/if}
					<Button variant="ghost" size="sm" onclick={() => gallery.letGo()}
						>{t('gallery.unpick')}</Button
					>
					{#if again.length > 0}
						<Button
							variant="secondary"
							size="sm"
							{...download}
							onclick={() => readPicked(again)}
							data-action="read-picked-again">{t('gallery.readAgain', { n: again.length })}</Button
						>
					{/if}
					{#if fresh.length > 0}
						<Button
							size="sm"
							{...download}
							onclick={() => readPicked(fresh)}
							data-action="read-picked"
						>
							<ScanText data-icon="inline-start" />
							{t('gallery.readPicked', { n: fresh.length })}
						</Button>
					{/if}
					<Button
						bind:ref={arrangeButton}
						variant="secondary"
						size="sm"
						disabled={!chosenScans[0] || !isArrangeable(chosenScans[0])}
						onclick={() => (arranging = chosenScans)}
						data-action="arrange-picked"><Crop data-icon="inline-start" />{arrangePicked}</Button
					>
					<Button
						variant="secondary"
						size="sm"
						disabled={chosen.length === 0}
						onclick={() => (exporting = true)}
						data-action="export-picked"><Download data-icon="inline-start" />{exportPicked}</Button
					>
				</div>
			{/if}
		</div>
	</div>
	{#if arranging}
		{const [page, ...others] = $derived(arranging)}
		<div class="bg-background absolute inset-0 z-10 flex flex-col">
			<ScanArranger {page} {others} onclose={() => arranged([page, ...others])} />
		</div>
	{/if}
</div>

<ExportDialog bind:open={exporting} {volume} {chosen} />
