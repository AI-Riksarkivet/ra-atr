<script lang="ts">
	// The open page's scan, and how it is made into pages: a person cuts it at the fold, crops it or turns it, sees what
	// comes of that, and what was found on the scan without them.
	import { onDestroy, untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { BookOpen, Crop, RectangleVertical, RotateCcw, RotateCw } from '@lucide/svelte';
	import {
		arrangementOf,
		croppedTo,
		partSize,
		partsOf,
		turnedBy,
		turnedOnce,
		wholeOf,
		type Arrangement,
		type Part,
		type Size,
	} from '@ra-atr/document';
	import { ScanStage, type ScanMark } from '@ra-atr/page-viewer';
	import { arrangementFor, isOpening } from '@ra-atr/reading';
	import { amountOf } from '#lib/amounts.ts';
	import DriftingInk from '#lib/shell/DriftingInk.svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { isCovered, keyIn, ZOOM_KEYS } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { linesOutside } from '#lib/scans/move-text.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import PartPicture from '#lib/scans/PartPicture.svelte';
	import { scans, trueSize } from '#lib/scans/scans.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { isArrangeable, type Step } from './arrangeable.ts';
	import { whatChanged } from './arranged.ts';
	import { tellChange } from './change-notice.svelte.ts';
	import { stageWording } from './look.svelte.ts';
	import ScansUnasked from './ScansUnasked.svelte';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	let {
		page,
		others = [],
		step = 'any',
		onclose,
	}: {
		page: ImageDocument;
		/** The first pages of other scans, with which the same is done. */
		others?: readonly ImageDocument[];
		/** What the person came for: it is begun. */
		step?: Step | 'any';
		onclose: () => void;
	} = $props();

	const id = $props.id();
	const WAYS = [
		{ as: 'whole', Icon: RectangleVertical },
		{ as: 'pages', Icon: BookOpen },
		{ as: 'crop', Icon: Crop },
	] as const;
	/** A frame to begin with. */
	const FRAME = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
	/** So many scans are shown with what comes of them: each follows the hand. */
	const SHOWN = 48;
	/** So many are measured at a time. */
	const AT_ONCE = 8;

	/** The scan's first page, and the arrangement that is there already. */
	const [first, before] = untrack(() => {
		const pages = library.pagesBeside(page);
		return [pages[0], arrangementOf(pages.flatMap(({ part }) => $state.snapshot(part) ?? []))];
	});
	const scan: Size = $state.snapshot(first.part?.scan ?? first.imageSize!);

	let how = $state.raw<Arrangement>(before);
	/** The last one of each kind, for who goes back and forth between them. */
	const tried = new Map<Arrangement['as'], Arrangement>([[before.as, before]]);

	const all = untrack(() => [first, ...others]);
	const isSeveral = all.length > 1;
	const title = isSeveral
		? t('scan.title.many', { n: all.length })
		: t('scan.title', { n: first.pageNumber });
	/** The one of them that is seen large. */
	let seen = $state.raw(first);

	const sizeOf = (each: ImageDocument): Size => each.part?.scan ?? each.imageSize ?? scan;
	/** The pages that come of a scan. */
	const madeOf = (each: ImageDocument): Part[] => {
		const made = partsOf(how, sizeOf(each));
		return made.length > 0 ? made : [wholeOf(sizeOf(each))];
	};
	const parts = $derived(partsOf(how, scan));
	const { turn } = $derived(how);
	const mark = $derived<ScanMark>(
		how.as === 'pages'
			? { cut: how.at, ...(how.foot !== undefined && { foot: how.foot }) }
			: how.as === 'crop'
				? { crop: how.to, ...(how.corners && { corners: how.corners }) }
				: null,
	);
	const previews = $derived(madeOf(first));
	/** Its turn to be read may come while a person is at this. */
	const isFree = $derived(isArrangeable(page) && !others.some((each) => library.isRead(each)));
	const texts = $derived(
		isFree
			? untrack(() =>
					all
						.filter((each) => library.pagesBeside(each).some(({ lines }) => lines.length > 0))
						.map((each) => ({ each, readings: library.readings(each) })),
				)
			: [],
	);
	const lost = $derived(
		texts.reduce((sum, { each, readings }) => sum + linesOutside(readings, madeOf(each)), 0),
	);
	/** Their sizes are asked for. */
	let isMeasuring = $state(false);
	let isGone = false;
	onDestroy(() => (isGone = true));

	let looking = $state(true);
	void scans.look(first).then(() => (looking = false));
	const finding = $derived(first.finding);
	const found = $derived(finding ? arrangementFor(finding) : null);
	const sure = $derived(
		finding ? Math.round(100 * (isOpening(finding) ? finding.opening : 1 - finding.opening)) : 0,
	);

	const same = (one: Arrangement, other: Arrangement): boolean =>
		JSON.stringify(partsOf(one, scan)) === JSON.stringify(partsOf(other, scan));

	let stage = $state<ScanStage>();
	let picture = $state('');
	// Turned, it is another picture.
	$effect(() => {
		const wanted = turn;
		let [address, gone] = ['', false];
		picture = '';
		void library.scanPicture(seen, wanted).then((scan) => {
			if (scan && !gone) picture = address = URL.createObjectURL(scan);
		});
		return () => {
			gone = true;
			if (address) URL.revokeObjectURL(address);
		};
	});

	function set(next: Arrangement): void {
		how = next;
		tried.set(next.as, next);
	}

	function choose(as: Arrangement['as']): void {
		const last = tried.get(as) ?? (found?.as === as ? found : undefined);
		if (last?.turn === turn) set(last);
		else if (as === 'pages') set({ as, turn, at: 0.5 });
		else set(as === 'crop' ? { as, turn, to: FRAME } : { as, turn });
	}

	untrack(() => {
		if (step !== 'any' && step !== 'turn' && step !== how.as) choose(step);
	});

	function onmark(mark: ScanMark): void {
		if (how.as === 'pages' && mark && 'cut' in mark) {
			const { foot: _, ...rest } = how;
			set({ ...rest, at: mark.cut, ...(mark.foot !== undefined && { foot: mark.foot }) });
		}
		if (how.as === 'crop' && mark && 'crop' in mark) set({ ...how, to: mark.crop });
	}

	/** Keep a frame, or what lies between corners of its own. They begin where the frame is, and end in one round them. */
	function shape(as: string): void {
		if (how.as !== 'crop') return;
		const { x, y, w, h } = how.to;
		const [right, bottom] = [x + w, y + h];
		if (as === 'frame') set({ as: 'crop', turn, to: how.to });
		else
			set(
				croppedTo(turn, [
					{ x, y },
					{ x: right, y },
					{ x: right, y: bottom },
					{ x, y: bottom },
				]),
			);
	}

	/** Turn one of the two pages, which can lie in the scan in another way than the other. */
	function turnPage(i: number): void {
		if (how.as !== 'pages') return;
		const [left = 0, right = 0] = how.further ?? [];
		set({
			...how,
			further: i === 0 ? [turnedBy(left, 90), right] : [left, turnedBy(right, 90)],
		});
	}

	/** The same with every one of them, whatever shape it has. */
	async function doneWithAll(): Promise<void> {
		isMeasuring = true;
		const made = new Map<ImageDocument, Part[]>();
		for (let i = 0; i < all.length && !isGone; i += AT_ONCE)
			await Promise.all(
				all.slice(i, i + AT_ONCE).map(async (each) => {
					const size = $state.snapshot(each.part?.scan) ?? (await trueSize(each));
					if (size) made.set(each, partsOf(how, size));
				}),
			);
		// Given up meanwhile.
		if (isGone) return;
		onclose();
		edits.arrangeAll(first.volumeId, made, all.length);
	}

	function done(): void {
		if (!isFree || isMeasuring) return;
		if (isSeveral) return void doneWithAll();
		onclose();
		if (same(before, how)) {
			// It is theirs now: nothing more is done with it without asking.
			first.arrangedByHand = true;
			library.keep(first);
			return;
		}
		edits.arrange(first, parts);
		tellChange(first, t(`scan.done.${whatChanged(before, how)}`, { n: first.pageNumber }));
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.defaultPrevented) return;
		const zoom = keyIn(ZOOM_KEYS, e);
		if (e.key === 'Escape') onclose();
		else if (zoom && !isCovered()) stage?.[zoom]();
	}}
/>

<section
	class="flex min-h-0 flex-1 flex-col outline-none"
	aria-label={title}
	tabindex="-1"
	data-scan-arranger={how.as}
	{@attach (section) => {
		const first = step === 'turn' && section.querySelector<HTMLElement>('[data-action=turn-right]');
		(first || section).focus({ preventScroll: true });
	}}
>
	<div
		class="border-sidebar-border bg-sidebar flex h-11 shrink-0 items-center gap-2 border-b px-2 pl-3"
	>
		<h2 class="min-w-0 truncate text-sm font-medium">
			{title}
		</h2>
		<div class="ml-auto flex shrink-0 gap-2">
			<Button variant="secondary" size="sm" onclick={onclose}>{t('cancel')}</Button>
			<WaitButton
				size="sm"
				onclick={done}
				isWaiting={isMeasuring}
				waits={t('done')}
				aria-disabled={!isFree}
				{...tip(isFree ? '' : t(isSeveral ? 'scan.all.wait' : 'scan.wait'))}
				data-action="arranged">{t('done')}</WaitButton
			>
		</div>
	</div>
	<div class="bg-background flex min-h-0 flex-1 md:gap-1.5 md:p-1.5 upright:flex-col">
		<div
			class="border-border relative min-h-0 min-w-0 flex-1 overflow-hidden md:rounded-lg md:border"
		>
			<DriftingInk />
			<ScanStage
				bind:this={stage}
				{picture}
				label={seen.name}
				{mark}
				names={[
					t('page.number', { n: t('page.left', { n: seen.pageNumber }) }),
					t('page.number', { n: t('page.right', { n: seen.pageNumber }) }),
				]}
				words={{
					cut: t('scan.cut'),
					ends: [t('scan.cut.head'), t('scan.cut.foot')],
					corner: (n, x, y) => t('scan.corner', { n, x, y }),
					between: t('scan.corner.more'),
					edges: {
						left: t('scan.edge.left'),
						top: t('scan.edge.top'),
						right: t('scan.edge.right'),
						bottom: t('scan.edge.bottom'),
					},
					at: (n) => t('scan.at', { n }),
				}}
				wording={stageWording()}
				{onmark}
				oncorners={(corners) => set(croppedTo(turn, corners))}
			/>
		</div>
		<aside
			class="border-border bg-card flex w-80 shrink-0 flex-col gap-6 overflow-y-auto p-4 text-sm max-md:border-l md:rounded-lg md:border upright:h-1/2 upright:w-full upright:border-t upright:border-l-0"
			aria-label={t('tools.arrange')}
		>
			<fieldset class="flex flex-col gap-2">
				<legend class="text-muted-foreground mb-2 text-xs font-medium">{t('scan.as')}</legend>
				<div class="border-border divide-border divide-y overflow-hidden rounded-lg border">
					{#each WAYS as { as, Icon } (as)}
						<label
							class="hover:bg-accent has-checked:bg-secondary has-focus-visible:ring-ring flex cursor-pointer gap-3 px-3 py-2.5 transition-colors duration-(--duration-fast) has-checked:shadow-[inset_2px_0_0_0_var(--primary)] has-focus-visible:ring-2 has-focus-visible:ring-inset"
							data-scan-as={as}
						>
							<input
								type="radio"
								class="sr-only"
								name="{id}-as"
								value={as}
								aria-labelledby="{id}-{as}"
								aria-describedby="{id}-{as}-about"
								checked={how.as === as}
								onchange={() => choose(as)}
							/>
							<Icon class="text-muted-foreground mt-0.5 size-4 shrink-0" />
							<span class="flex min-w-0 flex-col gap-0.5">
								<span id="{id}-{as}" class="font-medium">{t(`scan.as.${as}`)}</span>
								<span id="{id}-{as}-about" class="text-muted-foreground text-xs text-pretty">
									{t(`scan.as.${as}.about`)}
									{#if how.as === as && as !== 'whole'}
										<span class="text-foreground mt-1 block"
											>{t(
												how.as === 'crop' && how.corners ? 'scan.corners.how' : `scan.as.${as}.how`,
											)}</span
										>
									{/if}
								</span>
							</span>
						</label>
					{/each}
				</div>
			</fieldset>

			{#if how.as === 'crop'}
				<div class="flex flex-col items-start gap-2">
					<h3 class="text-muted-foreground text-xs font-medium">{t('scan.shape')}</h3>
					<ToggleGroup.Root
						bind:value={() => (how.as === 'crop' && how.corners ? 'corners' : 'frame'), shape}
						label={t('scan.shape')}
						size="sm"
					>
						<ToggleGroup.Item value="frame">{t('scan.shape.frame')}</ToggleGroup.Item>
						<ToggleGroup.Item value="corners">{t('scan.shape.corners')}</ToggleGroup.Item>
					</ToggleGroup.Root>
				</div>
			{/if}

			<div class="flex flex-col gap-2">
				<h3 class="text-muted-foreground text-xs font-medium">{t('scan.as.turn')}</h3>
				<div class="flex gap-2">
					<Button
						variant="secondary"
						size="sm"
						onclick={() => set(turnedOnce(how, false))}
						data-action="turn-left"
						><RotateCcw data-icon="inline-start" />{t('scan.turn.left')}</Button
					>
					<Button
						variant="secondary"
						size="sm"
						onclick={() => set(turnedOnce(how, true))}
						data-action="turn-right"
						><RotateCw data-icon="inline-start" />{t('scan.turn.right')}</Button
					>
				</div>
			</div>

			{#if !isSeveral}<div class="flex flex-col gap-2" data-scan-found={finding?.kind}>
					<h3 class="text-muted-foreground text-xs font-medium">{t('scan.found')}</h3>
					{#if finding && found}
						<p>
							{t(`scan.kind.${finding.kind}`)}
							<span class="text-muted-foreground tabular-nums"
								>· {t('scan.found.sure', { n: sure })}</span
							>
						</p>
						{#if !same(found, how)}
							<Button
								variant="secondary"
								size="sm"
								class="self-start"
								onclick={() => set(found)}
								data-action="as-found">{t('scan.found.use')}</Button
							>
						{/if}
					{:else if looking}
						<Spinner size="sm" label={t('scan.found.looking')} showLabel />
					{:else}
						<p class="text-muted-foreground">{t('scan.found.none')}</p>
					{/if}
				</div>{/if}

			<div class="flex flex-col gap-2">
				<h3 class="text-muted-foreground text-xs font-medium">{t('scan.pages')}</h3>
				{#if isSeveral}
					<p class="text-xs text-pretty">{t('scan.all', { n: all.length })}</p>
					<ul class="grid grid-cols-3 gap-1.5" data-scan-all>
						{#each all.slice(0, SHOWN) as each (each.id)}
							{const made = $derived(madeOf(each))}
							<li>
								<button
									type="button"
									class={[
										'hover:bg-accent focus-visible:ring-ring flex w-full flex-col items-center gap-1 rounded-sm border border-transparent p-1.5 text-xs outline-none focus-visible:ring-2',
										each === seen && CHOSEN,
									]}
									aria-pressed={each === seen}
									aria-label={t('page.number', { n: each.pageNumber })}
									onclick={() => (seen = each)}
								>
									<span class="flex h-20 w-full items-center justify-center gap-0.5">
										{#each made as part, i (i)}
											{const size = $derived(partSize(part))}
											<span
												class="bg-muted relative block max-h-full min-w-0 overflow-hidden rounded-xs"
												style:aspect-ratio={size.width / size.height}
												style:flex="0 1 {(5 * size.width) / size.height}rem"
											>
												{#if each.thumbUrl}<PartPicture src={each.thumbUrl} {part} />{/if}
											</span>
										{/each}
									</span>
									<span class="tabular-nums">{each.pageNumber}</span>
								</button>
							</li>
						{/each}
					</ul>
					{#if all.length > SHOWN}
						<p class="text-muted-foreground text-xs">
							{t('scan.all.more', { n: all.length - SHOWN })}
						</p>
					{/if}
				{:else}<ul class="flex items-start gap-3">
						{#each previews as part, i (i)}
							{const size = $derived(partSize(part))}
							{const ratio = $derived(size.width / size.height)}
							{const number = $derived(numberOf({ pageNumber: page.pageNumber, part }))}
							<!-- As wide as it is at a height that all of them have. -->
							<li
								class="flex min-w-0 flex-col gap-1.5"
								style:flex-basis="{8 * ratio}rem"
								data-scan-preview={part.side ?? 'whole'}
							>
								<span
									class="bg-muted relative block w-full overflow-hidden rounded-xs"
									style:aspect-ratio={ratio}
								>
									{#if first.thumbUrl}<PartPicture src={first.thumbUrl} {part} />{/if}
								</span>
								<span class="flex items-center justify-between gap-1 text-xs">
									{t('page.number', { n: number })}
									{#if how.as === 'pages'}
										<Button
											variant="ghost"
											size="icon-xs"
											aria-label={t('scan.turn.page', { n: number })}
											onclick={() => turnPage(i)}><RotateCw /></Button
										>
									{/if}
								</span>
							</li>
						{/each}
					</ul>{/if}
				<p class="text-warning-ink text-xs" aria-live="polite" data-scan-lost={lost}>
					{#if lost > 0}{amountOf('scan.lost', lost)}{/if}
				</p>
			</div>

			<div class="border-border mt-auto border-t pt-4"><ScansUnasked /></div>
		</aside>
	</div>
</section>
