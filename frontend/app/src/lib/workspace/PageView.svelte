<script lang="ts">
	// The open page: its volume's pages on the left, its picture with what was read marked on it, and the text on the
	// right.
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '@ui-kit/core/toast';
	import {
		PageFocus,
		PageStage,
		type Boxes,
		type MarkLook,
		type PageTarget,
	} from '@ra-atr/page-viewer';
	import { marksOf, nearest, shownOn, type Marks } from '@ra-atr/page-viewer/light';
	import { volumePath, pagePath } from '#lib/addresses.ts';
	import { blockName } from '#lib/block-names.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, PAGE_KEYS, takesKeys } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { PATIENCE, scans } from '#lib/scans/scans.svelte.ts';
	import { textName } from '#lib/text-names.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import type { ImageDocument, Rect } from '#lib/types.ts';
	import { Panes } from '#lib/ui/panes/index.ts';
	import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';
	import { isArrangeable } from './arrangeable.ts';
	import BoxActions from './BoxActions.svelte';
	import { checkOn } from './check-on.ts';
	import { checkPage } from './check-page.ts';
	import { comparing } from './comparing.svelte.ts';
	import ExportDialog from './ExportDialog.svelte';
	import FullComparison from './FullComparison.svelte';
	import LargeTable from './LargeTable.svelte';
	import { largeTable } from './large-table.svelte.ts';
	import { look, stageWording } from './look.svelte.ts';
	import Pager from './Pager.svelte';
	import PageStrip from './PageStrip.svelte';
	import PrintedPage from './PrintedPage.svelte';
	import { readPage, readRegion } from './read.ts';
	import { remove, removeChosen } from './remove.ts';
	import ScanArranger from './ScanArranger.svelte';
	import ScanOffer from './ScanOffer.svelte';
	import TextPanel from './TextPanel.svelte';
	import { TextView } from './text-view.svelte.ts';
	import Toolbar from './Toolbar.svelte';

	let { volume, page }: { volume: Volume; page: ImageDocument } = $props();

	/** Too narrow for the volume's pages at the left: the pager alone turns them. */
	const narrow = new MediaQuery('max-width: 767px');
	/** And for the text beside the page, which stands under it: `upright:` in app.css. */
	const upright = new MediaQuery('(max-width: 767px) and (max-aspect-ratio: 4/3)');

	const focus = new PageFocus();
	let stage = $state<PageStage>();
	let area = $state<HTMLElement>();
	let exporting = $state(false);
	/** The page's scan is being cut or cropped, in place of the page. */
	let arranging = $state(false);

	/** A search in the gallery goes on on the page that is opened from it. */
	const view = $derived(
		new TextView(page, focus, look.sought?.page === page.id ? look.sought.words : ''),
	);
	const has = $derived(marksOf(page));
	const marks = $derived(nearest(look.marks, has));
	/** A kind of block that is hidden is shown while it is asked for. */
	const markLook = $derived.by((): MarkLook => {
		const { areas, words } = look.markLook;
		const sought = view.pointedKind === null ? look.only.kinds : [view.pointedKind];
		const hidden = areas.hidden.filter((kind) => !sought.includes(kind));
		return { areas: { ...areas, hidden }, words };
	});

	const at = $derived(volume.pages.findIndex(({ id }) => id === page.id));
	const status = $derived(reading.stepOf(page));
	const arrangeable = $derived(isArrangeable(page));
	/** Beside two texts that have the window to themselves, or over such a table, the page is only looked at. */
	const tool = $derived(comparing.isFull || largeTable.isOn ? 'hand' : look.tool);

	const hasCards = $derived(!narrow.current && volume.pages.length > 1);
	/** How wide the cards of the volume's pages are to begin with. */
	const CARDS = 160;
	/** The width of a page for its height: few that stand upright are wider. */
	const PAGE = 0.75;
	/** Wider than this, a line's text and what stands at its end are too far apart. */
	const WIDEST = 800;

	/** What a page leaves its text when it is as high as the window lets it be, or else half of the room. */
	function besidePage({ width, height }: { width: number; height: number }): number {
		const room = width - (hasCards ? CARDS : 0);
		return Math.min(Math.max(room - PAGE * height, room / 2), WIDEST);
	}

	/** Show the page, cut and upright where that could be found out in time, and have the next one ready. */
	async function show(shown: ImageDocument): Promise<void> {
		const late = new Promise((resolve) => setTimeout(resolve, PATIENCE));
		await Promise.race([scans.see(shown, 'awaited'), late]);
		await library.show(shown);
		// Another page is open by now, or none: the volume can have been removed meanwhile, in another window too.
		if (page !== shown) return;
		const next = volume.pages[at + 1];
		if (!next) return;
		await scans.see(next);
		await library.picture(next);
	}

	// Another page is open, or its scan was made into other pages: nothing on it is chosen.
	$effect(() => {
		const open = page;
		void open.part;
		untrack(() => {
			arranging = false;
			focus.clear();
			opened.remember(open);
			void show(open);
		});
	});

	// Its picture may not have come while the archive was away, or while its file could not be read.
	let wasAway = false;
	$effect(() => {
		const isAway = reading.picturesAway !== null || library.isLost(page);
		if (wasAway && !isAway) untrack(() => void show(page));
		wasAway = isAway;
	});

	// The text that it is compared with is fetched when it is asked for, and again where the page is another part of its
	// scan.
	$effect(() => {
		const other = comparing.otherOf(page);
		void page.part;
		const beside = view;
		void untrack(async () => {
			if ((await beside.compareWith(other)) || !other) return;
			comparing.end();
			toast.error(t('version.gone', { name: textName(other) }));
		});
	});

	// The tour is about the page's text, which is not there while its scan is being cut.
	$effect(() => {
		if (tour.box) arranging = false;
	});

	// Its words get their places when it has been read, and a corrected line's again.
	$effect(() => {
		if (status === null) void wordPlaces.place(page);
	});

	/** To the page that many places on. */
	function turn(by: number): void {
		const to = volume.pages[at + by];
		if (to) void goto(resolve(pagePath(to)), { replace: true, reset: false });
	}

	function follow(to: PageTarget | Rect | null): void {
		if (to) stage?.follow('group' in to ? view.nearOnPage(to) : to);
	}

	async function arranged(): Promise<void> {
		arranging = false;
		await tick();
		area?.querySelector<HTMLElement>('[data-tool=arrange]')?.focus();
	}

	/** What is read in the region is chosen then. */
	function read(rect: Rect): void {
		look.tool = 'hand';
		focus.choose(null);
		void readRegion(page, rect);
	}

	/**
	 * Another box for a block of the page, or for a line. While the page is read they come and go, and beside two texts it is
	 * these that a person looks at.
	 */
	const boxes = $derived<Boxes | null>(
		reading.isAsked(page) || view.isCompared || largeTable.isOn
			? null
			: {
					words: {
						edges: {
							left: t('scan.edge.left'),
							top: t('scan.edge.top'),
							right: t('scan.edge.right'),
							bottom: t('scan.edge.bottom'),
						},
						at: (n) => t('scan.at', { n }),
						move: t('box.move'),
						how: t('box.move.how'),
					},
					nameOf: ({ group: id, line }) => {
						if (line !== null) return t('line.name', { n: view.places.get(line) ?? '' });
						const at = page.groups.findIndex((group) => group.id === id);
						return at < 0 ? '' : `${at + 1} · ${blockName(page.groups[at])}`;
					},
					onreshape: ({ group, line }, rect) => edits.reshape(page, { group, line }, rect),
					actions: boxActions,
				},
	);

	/** Draw this over the page; once more by its key: nothing. */
	function draw(wanted: Marks): void {
		if (!has.has(wanted)) return;
		look.bare = !look.bare && marks === wanted;
		look.marks = wanted;
	}

	/** Without the app's header (AppShell.svelte). It is the document that fills the screen: menus and tips are in it. */
	function fullscreen(): void {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void document.documentElement.requestFullscreen();
	}

	const does: Readonly<Record<keyof typeof PAGE_KEYS, () => void>> = {
		before: () => turn(-1),
		after: () => turn(1),
		go: () => area?.querySelector<HTMLElement>('[data-page-field]')?.focus(),
		gallery: () => volume.pages.length > 1 && void goto(resolve(volumePath(volume.id))),
		read: () => {
			// Pressed once too often it would stop what it began.
			if (!reading.isAsked(page) && !page.imageError) void readPage(page);
		},
		region: () => (look.tool = 'region'),
		hand: () => (look.tool = 'hand'),
		arrange: () => (arranging = arrangeable),
		fullscreen: () => {
			if (comparing.isFull) comparing.fill(false);
			else if (document.fullscreenEnabled) fullscreen();
		},
		print: () => window.print(),
		// One after the other.
		leave: () => {
			if (largeTable.isOn) largeTable.close();
			else if (comparing.isFull) comparing.fill(false);
			else if (look.tool === 'hand') view.clear();
			else look.tool = 'hand';
		},
		regions: () => draw('regions'),
		lines: () => draw('lines'),
		words: () => draw('words'),
		attention: () => draw('attention'),
		bare: () => (look.bare = !look.bare),
		lineBefore: () => follow(view.stepLine(-1)),
		lineAfter: () => follow(view.stepLine(1)),
		edit: () => view.edit(focus.chosenLine),
		check: () => follow(checkOn(view)),
		checkPage: () => checkPage(page),
		remove: () => follow(removeChosen(view)),
		undo: () => follow(view.goBack('undo')),
		redo: () => follow(view.goBack('redo')),
		search: () => area?.querySelector<HTMLElement>('[data-text-search]')?.focus(),
		nextApart: () => follow(view.stepApart(1)),
		beforeApart: () => follow(view.stepApart(-1)),
		take: () => view.takeOther(view.compared?.pair(view.chosenPair)),
		compareFull: () => {
			if (comparing.isFull) comparing.fill(false);
			// Its text is not all there yet.
			else if (view.isWritten) return;
			// Where there is nothing to compare with, that is said beside the page.
			else if (library.versionsOf(page).length > 0) comparing.fill(true);
			else comparing.start();
		},
		largeTable: () => !comparing.isFull && largeTable.open(view),
	};
	/** What the tools over the page do: these are not there while two texts have the window to themselves. */
	const BY_TOOLS: readonly (keyof typeof PAGE_KEYS)[] = [
		'read',
		'region',
		'hand',
		'arrange',
		'print',
		'regions',
		'lines',
		'words',
		'attention',
		'bare',
	];
	/** What is left of the keys while a table has it, where a letter is typed into a cell. */
	const OVER_TABLE: readonly (keyof typeof PAGE_KEYS)[] = ['leave', 'undo', 'redo'];

	/** What the keys that move something move by themselves. */
	const MOVED = '[role=slider], [role=radiogroup]';

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || arranging || takesKeys(e.target)) return;
		const key = keyIn(PAGE_KEYS, e);
		if (!key || (comparing.isFull && BY_TOOLS.includes(key))) return;
		if (largeTable.isOn && !OVER_TABLE.includes(key)) return;
		if (/^(Arrow|Page)/.test(e.key) && (e.target as Element).closest?.(MOVED)) return;
		e.preventDefault();
		does[key]();
	}
</script>

<svelte:window {onkeydown} />

{#snippet boxActions(target: PageTarget)}
	<BoxActions
		{page}
		{target}
		onread={() => stage?.takeKeys()}
		onremove={() => {
			remove(view, target);
			focus.choose(null);
		}}
	/>
{/snippet}

{#snippet strip()}
	<div class="border-border bg-card h-full overflow-hidden rounded-lg border">
		<PageStrip {volume} {page} />
	</div>
{/snippet}

{#snippet picture()}
	<div class="border-border h-full overflow-hidden md:rounded-lg md:border">
		<!-- It is made anew to measure, or to stop measuring, how fast it draws. -->
		{#key look.measured}
			<PageStage
				bind:this={stage}
				{page}
				picture={page.imageUrl}
				error={page.imageError}
				{focus}
				shown={shownOn(marks, look.bare || largeTable.isOn)}
				look={markLook}
				wording={stageWording()}
				nameOf={blockName}
				marked={reading.pendingOn(page)}
				only={look.bare || largeTable.isOn ? null : view.only}
				found={largeTable.isOn && view.isCompared ? [] : view.found}
				looked={look.bare ? [] : reading.lookedOn(page)}
				{tool}
				{boxes}
				adjust={look.adjust}
				{status}
				share={reading.takenIn(page)?.share}
				onregion={read}
				onretry={() => {
					reading.picturesAway?.tryNow();
					return library.show(page);
				}}
				onshown={() => follow(view.chosen)}
			>
				{#if upright.current && volume.pages.length > 1}<Pager {volume} {page} floating />{/if}
				{#if arrangeable}<ScanOffer {page} />{/if}
				{#if tool === 'region'}
					<p
						class="border-border bg-card/95 text-card-foreground pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-md border px-3 py-1.5 text-xs shadow-sm backdrop-blur max-md:top-3 max-md:bottom-auto max-md:w-max max-md:max-w-[calc(100%-1.5rem)]"
					>
						{t('tools.region.how')}
					</p>
				{/if}
			</PageStage>
		{/key}
	</div>
{/snippet}

{#snippet text()}
	<TextPanel
		{volume}
		{view}
		onfollow={follow}
		onshow={(group) => stage?.showOnly({ group, line: null })}
		onreshape={boxes &&
			((group) => {
				look.tool = 'hand';
				void stage?.hold({ group, line: null });
			})}
	/>
{/snippet}

{#if tour.box}<tour.box {view} isExporting={exporting} isArranging={arranging} />{/if}

<div class="flex min-h-0 w-full min-w-0 flex-1 flex-col print:hidden" bind:this={area}>
	<h1 class="sr-only">{titleOf(volume)}, {t('page.number', { n: numberOf(page) })}</h1>
	{#if arranging}
		<ScanArranger {page} onclose={arranged} />
	{:else if largeTable.isOn}
		<LargeTable
			{volume}
			{view}
			{picture}
			onfollow={follow}
			onfullscreen={document.fullscreenEnabled ? fullscreen : null}
		/>
	{:else if comparing.isFull}
		<FullComparison {view} {picture} stacked={upright.current}>{@render text()}</FullComparison>
	{:else}
		<Toolbar
			{volume}
			{page}
			{has}
			kinds={view.kinds}
			{marks}
			ondraw={draw}
			onarrange={arrangeable ? () => (arranging = true) : null}
			onexport={() => (exporting = true)}
			onfullscreen={document.fullscreenEnabled ? fullscreen : null}
		>
			{#if !upright.current && volume.pages.length > 1}<Pager {volume} {page} />{/if}
		</Toolbar>
		<div class="bg-background min-h-0 flex-1 md:p-1.5">
			<Panes
				name={upright.current ? 'ra-atr-panes-stacked' : 'ra-atr-panes'}
				stacked={upright.current}
				least={upright.current ? 160 : 360}
				before={hasCards
					? {
							content: strip,
							usual: () => CARDS,
							least: 112,
							label: t('panes.pages.width'),
							show: t('panes.pages.show'),
						}
					: null}
				after={{
					content: text,
					...(upright.current
						? { usual: ({ height }) => height / 2, least: 160, label: t('panes.text.height') }
						: { usual: besidePage, least: 340, label: t('panes.text.width') }),
					show: t('panes.text.show'),
				}}
				wording={{ size: (n) => t('panes.pixels', { n }), shut: t('panes.shut') }}
			>
				{@render picture()}
			</Panes>
		</div>
	{/if}
</div>

<PrintedPage {page} />
<ExportDialog bind:open={exporting} {volume} {page} />
