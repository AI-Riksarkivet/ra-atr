<script lang="ts">
	// The page's text beside another one of its texts: a column for each under its name, and a row for each line. What the
	// two do not have alike is marked in both, as with a highlighter. The lines that are the same step back, and are folded
	// away where there are several.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import * as Empty from '@ui-kit/core/empty';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { cn } from '@ui-kit/core/utils';
	import { ChevronDown, FileInput, ScanText, UnfoldVertical } from '@lucide/svelte';
	import { targetOf, type PageTarget } from '@ra-atr/page-viewer';
	import { amountOf } from '#lib/amounts.ts';
	import { blockName } from '#lib/block-names.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { isHere, type AnyText } from '#lib/library/versions.ts';
	import { engineDialog } from '#lib/shell/engine-dialog.svelte.ts';
	import { promptInFull, promptInWords, textDate, textName } from '#lib/text-names.ts';
	import { askForText } from '#lib/transcriptions/ask.ts';
	import type { Rect } from '#lib/types.ts';
	import { beginAtTop } from '#lib/ui/from-top.svelte.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { Pair } from './compared-page.svelte.ts';
	import { comparing } from './comparing.svelte.ts';
	import PairRow from './PairRow.svelte';
	import type { TextView } from './text-view.svelte.ts';
	import { canUseText, useText } from './use-text.ts';

	let {
		view,
		onfollow,
	}: {
		view: TextView;
		/** Bring what was chosen into view on the page. */
		onfollow: (to: PageTarget | Rect | null) => void;
	} = $props();

	const page = $derived(view.page);
	const all = $derived(comparing.textsOf(page));
	const own = $derived(comparing.ownOf(page));
	const other = $derived(comparing.otherOf(page));
	/** What can stand at the left, and at the right: the page's own text only at the left, where it can be corrected. */
	const lefts = $derived(all.filter(({ id }) => id !== other?.id));
	const rights = $derived(all.filter((text) => !isHere(text) && text.id !== own.id));
	const compared = $derived(view.compared);

	/** Under a text's name: what it is, or when it was made. */
	const aboutOf = (text: AnyText): string => {
		if (isHere(text)) return t('version.current');
		return [text.isAsRead && t('version.read'), textDate(text)].filter(Boolean).join(' · ');
	};
	const inWords = (text: AnyText, corrected = 0): string => {
		const asked = promptInWords(text, all);
		return [
			textName(text),
			aboutOf(text),
			corrected > 0 && amountOf('compare.corrected', corrected),
			asked && `${t('prompt')}: ${asked}`,
		]
			.filter(Boolean)
			.join(', ');
	};

	let list = $state<HTMLElement>();
	beginAtTop(
		() => page,
		() => [list],
	);
	/** The line that was pressed in the list: it is where the person looks. */
	let pressed: string | null = null;
	$effect(() => {
		// What was changed can have been chosen before.
		void view.changes;
		// While the mouse is pressed nothing moves under it.
		if (view.held) return;
		const row = view.chosenPair && list?.querySelector(`[data-pair="${view.chosenPair}"]`);
		if (row) bringIntoView(row, view.chosenPair === pressed ? 'nearest' : 'center');
	});

	const pairAt = (target: EventTarget | null): Pair | null => {
		const row = (target as Element).closest<HTMLElement>('[data-pair]');
		return compared?.pair(row?.dataset.pair ?? null) ?? null;
	};

	/** What is chosen, for a screen reader: what each of the two has there. */
	const said = $derived.by(() => {
		const pair = view.editing === null ? compared?.pair(view.chosenPair) : undefined;
		if (!pair || !other) return '';
		return [
			pair.number === null ? '' : t('line.name', { n: pair.number }),
			`${textName(own)}: ${pair.own?.text || t('compare.missing')}`,
			`${textName(other)}: ${pair.other.text || t('compare.missing')}`,
		]
			.filter(Boolean)
			.join('. ');
	});

	function onclick({ target }: MouseEvent): void {
		// A drag over the text selects it, which chooses no line.
		if (!getSelection()?.isCollapsed) return;
		const pair = pairAt(target);
		if (!pair) return;
		pressed = pair.id;
		const hit = targetOf(target);
		if (!hit) onfollow(view.choosePair(pair));
		else if (hit.line !== view.editing) onfollow(view.choose(hit));
	}

	/** Beside each other; one under the other where the panel is narrow, the page's own first. */
	const COLUMNS =
		'grid grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] @lg/text:grid-cols-[2.25rem_minmax(0,1fr)_2.25rem_minmax(0,1fr)]';
</script>

<!-- `corrected`: so many of its lines are a person's, and not of what its name says. -->
{#snippet name(text: AnyText, corrected = 0)}
	{const about = $derived(aboutOf(text))}
	{const asked = $derived(promptInWords(text, all))}
	<span class="flex min-w-0 flex-col">
		<span class="truncate text-sm font-semibold">{textName(text)}</span>
		<span class="text-muted-foreground flex min-w-0 flex-wrap gap-x-2 text-xs font-normal">
			{#if about}<span class="truncate">{about}</span>{/if}
			{#if corrected > 0}
				<span class="flex items-center gap-1 whitespace-nowrap" data-corrected
					><StatusMark size="sm" tone="accent" />{amountOf('compare.corrected', corrected)}</span
				>
			{/if}
		</span>
		{#if asked}
			<span
				class="text-muted-foreground truncate text-xs font-normal"
				{...tip(promptInFull(text))}
				data-prompt-of>{t('prompt')}: {asked}</span
			>
		{/if}
	</span>
{/snippet}

<!-- Which text stands there; where there is no other for that side, only its name. -->
{#snippet choice(text: AnyText, texts: readonly AnyText[], side: 'left' | 'with', corrected = 0)}
	{#if texts.length > 1}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="secondary"
						class="-my-1 -ml-2 h-auto min-w-0 shrink justify-start gap-2 self-start px-2 py-1 text-left"
						aria-label="{t(`compare.${side}`)}: {inWords(text, corrected)}"
						data-action="compare-{side}"
					>
						{@render name(text, corrected)}
						<ChevronDown class="text-muted-foreground" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start">
				<DropdownMenu.RadioGroup
					value={text.id}
					onValueChange={(id) => {
						const next = texts.find((each) => each.id === id);
						if (!next || !other) return;
						if (side === 'left') comparing.with(page, other, next);
						else comparing.with(page, next, own);
					}}
				>
					{#each texts as each (each.id)}
						<DropdownMenu.RadioItem value={each.id}>{@render name(each)}</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		{@render name(text, corrected)}
	{/if}
{/snippet}

{#if !other}
	{const isComing = $derived(reading.isAsked(page))}
	<Empty.Root size="sm" class="min-h-0 flex-1" data-compare-none={isComing ? 'coming' : ''}>
		<Empty.Header>
			<Empty.Title>{t(isComing ? 'text.waiting' : 'compare.none')}</Empty.Title>
			<Empty.Description>{t(isComing ? 'compare.coming' : 'compare.how')}</Empty.Description>
		</Empty.Header>
		{#if !isComing}
			<Empty.Content>
				{#if !page.imageError}
					<Button size="sm" onclick={() => engineDialog.show(page)} data-action="read-otherwise"
						><ScanText data-icon="inline-start" />{t('read.other')}</Button
					>
				{/if}
				<Button
					variant="secondary"
					size="sm"
					onclick={() => void askForText(page)}
					data-action="import"><FileInput data-icon="inline-start" />{t('import.page')}</Button
				>
			</Empty.Content>
		{/if}
	</Empty.Root>
{:else}
	<!-- What is pointed at is lit on the page, and what is pressed is brought into view there. The keys that go from line
	     to line are the page's (PageView.svelte). -->
	<div
		class="border-border min-h-0 flex-1 overflow-y-auto border-t low:flex-none low:overflow-visible"
		role="presentation"
		data-compare
		bind:this={list}
		onpointerover={({ target }) => view.pointAt(pairAt(target), targetOf(target))}
		onpointerleave={() => view.pointAt(null)}
		{onclick}
		ondblclick={({ target }) => view.edit(targetOf(target)?.line ?? null)}
	>
		<div class="mx-auto max-w-6xl" role="table" aria-label={t('compare')}>
			<div
				class={cn(COLUMNS, 'border-border bg-card sticky top-0 z-10 border-b shadow-xs')}
				role="row"
			>
				<span role="columnheader" class="sr-only">{t('compare.line')}</span>
				<div class="col-start-2 flex min-w-0 flex-col px-3 py-2" role="columnheader">
					{@render choice(own, lefts, 'left', compared?.corrected.own)}
				</div>
				<div
					class="bg-muted/60 col-span-2 col-start-2 row-start-2 flex min-w-0 items-center gap-2 py-2 pr-2 pl-3 @lg/text:col-span-1 @lg/text:col-start-4 @lg/text:row-start-1"
					role="columnheader"
				>
					<div class="flex min-w-0 flex-1">
						{@render choice(other, rights, 'with', compared?.corrected.other)}
					</div>
					<!-- It takes the place of what is on the page, which stands at the left then. -->
					{#if isHere(own) && !other.isAsRead}
						<Button
							variant="secondary"
							size="sm"
							class="shrink-0"
							aria-label={t('compare.use')}
							disabled={!canUseText(page)}
							data-action="use"
							onclick={() => useText(page, other)}
							><!-- In two narrow columns the name of the text needs the room. --><span
								class="@max-[41rem]/text:@lg/text:hidden"
								>{t('compare.use')}</span
							><span class="hidden @max-[41rem]/text:@lg/text:inline">{t(
								'version.use',
							)}</span></Button
						>
					{/if}
				</div>
			</div>
			{#if compared}
				{#each compared.rows as row (row.id)}
					{#if row.kind === 'pair'}
						<PairRow
							{view}
							pair={row.pair}
							isSettled={compared.isSettled(row.pair)}
							columns={COLUMNS}
							{onfollow}
						/>
					{:else}
						<div class="border-border text-muted-foreground border-b text-xs" role="row">
							<div role="cell" aria-colspan={4}>
								{#if row.kind === 'fold'}
									{const says = $derived(amountOf('compare.fold', row.pairs.length))}
									<button
										type="button"
										class="hover:text-foreground hover:bg-accent/40 focus-visible:ring-ring flex h-7 w-full items-center gap-2 pl-12 outline-none focus-visible:ring-2 focus-visible:ring-inset"
										data-action="unfold"
										onclick={() => compared.unfold(row.pairs)}
									>
										<UnfoldVertical class="size-3.5" />
										{says}
									</button>
								{:else}
									<p class="py-1.5 pl-12 font-medium">{row.number} · {blockName(row.group)}</p>
								{/if}
							</div>
						</div>
					{/if}
				{/each}
			{/if}
		</div>
	</div>
	<p class="sr-only" aria-live="polite">{said}</p>
{/if}
