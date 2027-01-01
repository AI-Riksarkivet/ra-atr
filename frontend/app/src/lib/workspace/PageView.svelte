<script lang="ts">
	// The open page: its volume's pages on the left, its picture with what was read marked on it, and the text on the
	// right.
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { toast } from '@ui-kit/core/toast';
	import {
		PageFocus,
		PageStage,
		type Boxes,
		type MarkLook,
		type PageTarget,
	} from '@ra-atr/page-viewer';
	import { AS_DESIGNED, marksOf, shownOn, type Marks } from '@ra-atr/page-viewer/light';
	import { volumePath, pagePath } from '#lib/addresses.ts';
	import { blockName } from '#lib/block-names.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, PAGE_KEYS, takesKeys } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { scans } from '#lib/scans/scans.svelte.ts';
	import { textName } from '#lib/text-names.ts';
	import { archiveText } from '#lib/transcriptions/archive-text.svelte.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import type { ImageDocument, Rect } from '#lib/types.ts';
	import { fullScreen } from '#lib/ui/full-screen.svelte.ts';
	import { Panes } from '#lib/ui/panes/index.ts';
	import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';
	import { isArrangeable, type Step } from './arrangeable.ts';
	import BoxActions from './BoxActions.svelte';
	import { arrive, checkOn } from './check-on.ts';
	import { checkPage } from './check-page.ts';
	import { comparing } from './comparing.svelte.ts';
	import ExportDialog from './ExportDialog.svelte';
	import FullComparison from './FullComparison.svelte';
	import OrderBar from './OrderBar.svelte';
	import FrameUse from './FrameUse.svelte';
	import FullScreenButton from './FullScreenButton.svelte';
	import LargeTable from './LargeTable.svelte';
	import { largeTable } from './large-table.svelte.ts';
	import { look, stageWording } from './look.svelte.ts';
	import { galleryOf } from './gallery-state.svelte.ts';
	import { isWithin, roundOf } from './round.ts';
	import Pager from './Pager.svelte';
	import PageStrip from './PageStrip.svelte';
	import PrintedPage from './PrintedPage.svelte';
	import { readPage, readRegion } from './read.ts';
	import { canChangeLines, remove, removeChosen } from './remove.ts';
	import ScanArranger from './ScanArranger.svelte';
	import SmallPage from './SmallPage.svelte';
	import ScanOffer from './ScanOffer.svelte';
	import TextPanel from './TextPanel.svelte';
	import { TextView } from './text-view.svelte.ts';
	import Toolbar from './Toolbar.svelte';

	let { volume, page }: { volume: Volume; page: ImageDocument } = $props();

	/** Too narrow for the volume's pages at the left: the pager stands over the open one. */
	const narrow = new MediaQuery('max-width: 767px');
	/** And for the text beside the page, which stands under it: `upright:` in app.css. */
	const upright = new MediaQuery('(max-width: 767px) and (max-aspect-ratio: 4/3)');

	const focus = new PageFocus();
	let stage = $state<PageStage>();
	let area = $state<HTMLElement>();
	let exporting = $state(false);
	/** The page's scan is being cut, cropped or turned, in place of the page: what the person came for. */
	let arranging = $state<Step | 'any' | null>(null);

	/** A search in the gallery goes on on the page that is opened from it. */
	const view = $derived(
		new TextView(page, focus, look.sought?.page === page.id ? look.sought.words : ''),
	);
	const has = $derived(marksOf(page));
	/** A large table has the window, and beside it the page shows nothing but the cell that the person is in. */
	const marks = $derived.by((): readonly Marks[] => {
		if (largeTable.isOn) return [];
		return ordered ? ['regions'] : look.marks;
	});
	/** A kind of block that is hidden is shown while it is asked for. */
	const markLook = $derived.by((): MarkLook => {
		const { areas, found, ...others } = look.markLook;
		const sought = view.pointedKind === null ? look.only.kinds : [view.pointedKind];
		const hidden = areas.hidden.filter((kind) => !sought.includes(kind));
		return {
			...others,
			areas: { ...areas, hidden },
			// What two texts do not have alike is no find: it has the same colour on the page as in the texts.
			found: view.isCompared ? AS_DESIGNED.found : found,
		};
	});

	/** What the arrows go through. */
	const pages = $derived(roundOf(volume, page) ?? volume.pages);
	const at = $derived(pages.indexOf(page));
	const status = $derived(reading.stepOf(page));
	const arrangeable = $derived(isArrangeable(page));
	/** Beside two texts that have the window to themselves, or over such a table, the page is only looked at. */
	const tool = $derived(comparing.isFull || largeTable.isOn ? 'hand' : look.tool);
	/** The regions pressed so far, while they are put in order: not where there is no tool bar to end it in. */
	const ordered = $derived(comparing.isFull || largeTable.isOn ? null : view.ordering.pressed);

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
		await scans.open(shown, opened.pageName);
		// The address calls for the other page of its scan, which is there now, or another one is open by now.
		if (page !== shown) return;
		void archiveText.bring(shown);
		await library.show(shown);
		// Another page is open by now, or none: the volume can have been removed meanwhile, in another window too.
		if (page !== shown) return;
		const next = pages[at + 1];
		if (!next) return;
		await scans.see(next);
		void archiveText.bring(next);
		await library.picture(next);
	}

	// Another page is open, or its scan was made into other pages: nothing on it is chosen, but where `K` led there.
	$effect(() => {
		const open = page;
		void open.part;
		untrack(() => {
			arranging = null;
			focus.clear();
			arrive(view);
			opened.remember(volume, open);
			void show(open);
		});
	});

	// What a list of the volume's tags has led to, also where its page was open already.
	$effect(() => {
		const { led } = look;
		if (led?.page !== page.id) return;
		untrack(() => {
			look.led = null;
			if (view.isCompared) comparing.end();
			view.showAll();
			follow(view.choose(led.target));
			view.changes++;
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
		const own = comparing.ownOf(page);
		void page.part;
		const beside = view;
		void untrack(async () => {
			if ((await beside.compareWith(other, own)) || !other) return;
			comparing.end();
			toast.error(t('version.gone', { name: textName(other) }));
		});
	});

	// The tour is about the page's text, which is not there while its scan is being cut.
	$effect(() => {
		if (tour.box) arranging = null;
	});

	// Its words get their places when it has been read, and a corrected line's again.
	$effect(() => {
		if (status === null) void wordPlaces.place(page);
	});

	beforeNavigate(({ to }) => {
		if (!isWithin(volume, to)) galleryOf(volume).round = null;
	});

	/** To the page that many places on. */
	function turn(by: number): void {
		const to = pages[at + by];
		if (to) void goto(resolve(pagePath(to)), { replace: true, reset: false });
	}

	function follow(to: PageTarget | Rect | null): void {
		if (!to) return;
		const row = largeTable.isOn && 'group' in to ? view.rowOnPage(to) : null;
		stage?.follow(row ?? ('group' in to ? view.nearOnPage(to) : to));
	}

	async function arranged(): Promise<void> {
		arranging = null;
		await tick();
		area?.querySelector<HTMLElement>('[data-tool=picture]')?.focus();
	}

	/** What is read in the region is chosen then; or the person writes in it at once. */
	function framed(rect: Rect): void {
		if (look.frame === 'write' && !canChangeLines(page)) return void toast(t('tools.region.later'));
		look.tool = 'hand';
		if (look.frame === 'write') return follow(view.writeIn(rect));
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

	/** Draw these marks over the page too, or no longer. */
	function draw(one: Marks): void {
		if (has.has(one)) look.turn(one);
	}

	/** Pressed shortly the key puts the glass there or away, and held longer than this it is there for as long. */
	const HELD_MS = 350;
	let lensKey: number | null = null;
	function holdLens(): void {
		if (look.lens) return void (look.lens = false);
		look.lens = true;
		lensKey = performance.now();
	}
	function onkeyup(e: KeyboardEvent): void {
		if (lensKey === null || keyIn(PAGE_KEYS, e) !== 'lens') return;
		if (performance.now() - lensKey > HELD_MS) look.lens = false;
		lensKey = null;
	}

	const does: Readonly<Record<keyof typeof PAGE_KEYS, () => void>> = {
		before: () => turn(-1),
		after: () => turn(1),
		go: () => area?.querySelector<HTMLElement>('[data-page-field]')?.focus(),
		gallery: () => !library.isOnePage(volume) && void goto(resolve(volumePath(volume.id))),
		read: () => {
			// Pressed once too often it would stop what it began.
			if (!reading.isAsked(page) && !page.imageError) void readPage(page);
		},
		region: () => (look.tool = 'region'),
		hand: () => (look.tool = 'hand'),
		lens: () => holdLens(),
		arrange: () => (arranging = arrangeable ? 'any' : null),
		fullscreen: () => {
			if (comparing.isFull) comparing.fill(false);
			// Without the app's header (AppShell.svelte).
			else if (fullScreen.isThere) fullScreen.turn();
		},
		print: () => window.print(),
		// One after the other.
		leave: () => {
			if (largeTable.isOn) largeTable.close();
			else if (comparing.isFull) comparing.fill(false);
			else if (view.ordering.pressed) view.ordering.end(true);
			else if (look.tool === 'hand') view.clear();
			else look.tool = 'hand';
		},
		regions: () => draw('regions'),
		lines: () => draw('lines'),
		words: () => draw('words'),
		attention: () => draw('attention'),
		bare: () => look.hide(),
		zoomIn: () => stage?.zoomIn(),
		zoomOut: () => stage?.zoomOut(),
		fit: () => stage?.fit(),
		actualSize: () => stage?.actualSize(),
		lineBefore: () => follow(view.stepRow(-1)),
		lineAfter: () => follow(view.stepRow(1)),
		earlier: () => follow(view.moveChosen(-1)),
		later: () => follow(view.moveChosen(1)),
		edit: () => view.edit(focus.chosenLine),
		check: () => follow(checkOn(view)),
		checkPage: () => checkPage(page),
		remove: () => follow(removeChosen(view)),
		undo: () => follow(view.goBack('undo')),
		redo: () => follow(view.goBack('redo')),
		tags: () => (look.tagsOpen = !look.tagsOpen),
		search: () => area?.querySelector<HTMLElement>('[data-text-search]')?.focus(),
		nextApart: () => follow(view.stepApart(1)),
		beforeApart: () => follow(view.stepApart(-1)),
		take: () => view.takeOther(view.compared?.pair(view.chosenPair)),
		compareFull: () => {
			if (comparing.isFull) comparing.fill(false);
			// Its text is not all there yet.
			else if (view.isWritten) return;
			// Where there is nothing to compare with, that is said beside the page.
			else if (comparing.textsOf(page).length > 1) comparing.fill(true);
			else comparing.start();
		},
		largeTable: () => !comparing.isFull && largeTable.open(view),
	};
	/** What the tools over the page do: these are not there while two texts have the window to themselves. */
	const BY_TOOLS: readonly (keyof typeof PAGE_KEYS)[] = [
		'read',
		'region',
		'hand',
		'lens',
		'arrange',
		'print',
		'regions',
		'lines',
		'words',
		'attention',
		'bare',
		'zoomIn',
		'zoomOut',
		'fit',
		'actualSize',
	];
	/** What is left of the keys while a table has it, where a letter is typed into a cell. */
	const OVER_TABLE: readonly (keyof typeof PAGE_KEYS)[] = ['leave', 'undo', 'redo'];

	/** What the keys that move something move by themselves. With Alt they are the page's there as well. */
	const MOVED = '[role=slider], [role=radiogroup]';

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || arranging || takesKeys(e.target)) return;
		const key = keyIn(PAGE_KEYS, e);
		if (!key || (comparing.isFull && BY_TOOLS.includes(key))) return;
		if (largeTable.isOn && !OVER_TABLE.includes(key)) return;
		const isMove = /^(Arrow|Page)/.test(e.key) && !e.altKey;
		if (isMove && (e.target as Element).closest?.(MOVED)) return;
		// Held down it would say of line after line that it is right, and nobody would have looked at them.
		if ((key === 'check' || key === 'lens') && e.repeat) return;
		e.preventDefault();
		does[key]();
	}

	/**
	 * A menu's button opens its menu with the arrow down whatever is held with it: with Alt the key is the page's first.
	 * At the document, so that the text beside the page has noted at the window what has the keyboard, to give it back.
	 */
	function onkeydowncapture(e: KeyboardEvent): void {
		if (!e.altKey) return;
		onkeydown(e);
		if (e.defaultPrevented) e.stopPropagation();
	}
</script>

<svelte:window {onkeydown} {onkeyup} onblur={() => (lensKey = null)} />
<svelte:document {onkeydowncapture} />

{#snippet boxActions(target: PageTarget)}
	<BoxActions
		{view}
		{target}
		onfollow={follow}
		onread={() => stage?.takeKeys()}
		onremove={() => {
			remove(view, target);
			focus.choose(null);
		}}
	/>
{/snippet}

{#snippet strip()}
	<div class="sheet flex h-full flex-col overflow-hidden">
		<PageStrip
			{volume}
			{page}
			seen={stage?.seen() ?? null}
			onlook={(at, isHeld) => stage?.turnTo(at, isHeld)}
		/>
	</div>
{/snippet}

{#snippet beforeZoom()}
	<!-- A table or a comparison that has the window to itself has it in its bar. -->
	{#if volume.pages.length > 1 && !comparing.isFull && !largeTable.isOn}
		<Pager {volume} {page} place="toolbar" />
		<div class="bg-border mx-0.5 h-4 w-px" aria-hidden="true"></div>
	{/if}
{/snippet}

{#snippet besideZoom()}
	{#if fullScreen.isThere && !comparing.isFull && !largeTable.isOn}
		<div class="bg-border mx-0.5 h-4 w-px" aria-hidden="true"></div>
		<FullScreenButton size="icon-xs" />
	{/if}
{/snippet}

{#snippet now()}
	{#if tool === 'region'}
		<FrameUse />
	{:else if ordered}
		<OrderBar {view} pressed={ordered} />
	{/if}
{/snippet}

{#snippet picture()}
	<div class="border-border relative h-full overflow-hidden md:rounded-lg md:border" data-stage>
		<!-- It is made anew to measure, or to stop measuring, how fast it draws. -->
		{#key look.measured}
			<PageStage
				bind:this={stage}
				{page}
				picture={page.imageUrl}
				error={page.imageError}
				{focus}
				shown={shownOn(marks, has)}
				look={markLook}
				wording={stageWording()}
				nameOf={blockName}
				marked={[...reading.pendingOn(page), ...(look.tagsOpen ? view.tags.markedPlaces : [])]}
				only={marks.length > 0 ? view.only : null}
				found={largeTable.isOn && view.isCompared ? [] : view.found}
				looked={look.marks.length > 0 ? reading.lookedOn(page) : []}
				{tool}
				picking={tool === 'hand' && ordered
					? { picked: ordered, onpick: (group) => view.ordering.press(group) }
					: null}
				boxes={ordered ? null : boxes}
				adjust={look.adjust}
				lens={look.lens}
				{status}
				share={reading.takenIn(page)?.share}
				onregion={framed}
				onretry={() => {
					reading.picturesAway?.tryNow();
					return library.show(page);
				}}
				onshown={() => follow(view.chosen)}
				{beforeZoom}
				{besideZoom}
			>
				{#snippet waiting()}<SmallPage {page} />{/snippet}
				{#if arrangeable}<ScanOffer {page} />{/if}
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

{#if tour.box}<tour.box {view} isExporting={exporting} isArranging={arranging !== null} />{/if}

<div class="flex min-h-0 w-full min-w-0 flex-1 flex-col print:hidden" bind:this={area}>
	<h1 class="sr-only">{titleOf(volume)}, {t('page.number', { n: numberOf(page) })}</h1>
	{#if arranging}
		<ScanArranger {page} step={arranging} onclose={arranged} />
	{:else if largeTable.isOn}
		<LargeTable {volume} {view} {picture} onfollow={follow} />
	{:else if comparing.isFull}
		<FullComparison {view} {picture} stacked={upright.current}>{@render text()}</FullComparison>
	{:else}
		<Toolbar
			{volume}
			{page}
			{has}
			kinds={view.kinds}
			onarrange={arrangeable ? (step) => (arranging = step) : null}
			onexport={() => (exporting = true)}
			{now}
		/>
		<div class="min-h-0 flex-1 md:p-1.5">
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
