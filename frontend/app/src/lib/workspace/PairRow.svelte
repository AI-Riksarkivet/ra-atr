<script lang="ts">
	// A line as each of two texts has it: beside each other, and one under the other where there is no room for that. The
	// chosen one has what is written on the page over it, which says who of the two is right.
	import { Button } from '@ui-kit/core/button';
	import { cn } from '@ui-kit/core/utils';
	import { ArrowLeft, Check, Trash2 } from '@lucide/svelte';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import type { Pair } from './compared-page.svelte.ts';
	import ComparedText from './ComparedText.svelte';
	import { comparing } from './comparing.svelte.ts';
	import LineEditor from './LineEditor.svelte';
	import LinePicture from './LinePicture.svelte';
	import { canChangeLines, remove } from './remove.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		pair,
		isSettled,
		columns,
		onfollow,
	}: {
		view: TextView;
		pair: Pair;
		/** The two have it alike since the person has seen to it. */
		isSettled: boolean;
		/** The columns that all the rows lie in. */
		columns: string;
		onfollow: (target: PageTarget | null) => void;
	} = $props();

	const { own, number, line, group, apart, other, extra, isSame, written } = $derived(pair);
	const isChosen = $derived(view.chosenPair === pair.id);
	const { isFull } = $derived(comparing);
	/** With the window to themselves there is room to show for each line that differs what is written there. */
	const isCut = $derived(isChosen || (isFull && (!isSame || isSettled)));
	const isEdited = $derived(line !== null && view.editing === line.id);
	const cells = $derived(group ? view.tables.get(group.id)?.cells : undefined);
	/** A table's row has a field for each of its cells, and all of the room for them. */
	const isWide = $derived(isEdited && cells !== undefined);
	const cut = $derived(isCut ? view.compared?.cuts.find((cut) => cut.pair === pair) : undefined);
	const isOnlyHere = $derived(!isSame && other.text === '');

	function drop(): void {
		if (!line || !group) return;
		const wasChosen = isChosen;
		const next = remove(view, { group: group.id, line: line.id });
		if (wasChosen) onfollow(next && view.choose(next));
	}
</script>

<!-- What makes the two alike: the other text's line on the page, or none where that has none. -->
{#snippet way(label: string, Icon: typeof ArrowLeft, action: string, onpress: () => void)}
	<Button
		variant={action === 'take' ? 'outline' : 'ghost'}
		size="icon-xs"
		class={action === 'take' ? undefined : 'text-muted-foreground'}
		aria-label={label}
		aria-keyshortcuts={isChosen
			? keyOf(action === 'take' ? PAGE_KEYS.take : PAGE_KEYS.remove)
			: undefined}
		data-action={action}
		onclick={(e) => {
			e.stopPropagation();
			onpress();
		}}><Icon /></Button
	>
{/snippet}

{#snippet nothing()}
	<span class="text-muted-foreground text-xs leading-[inherit]">{t('compare.missing')}</span>
{/snippet}

<div
	class={cn(
		'border-border scroll-mt-24 border-b [--found:var(--highlight)] @lg/text:scroll-mt-14',
		isFull ? 'text-base/7' : 'text-sm/6',
		isSame && 'text-muted-foreground',
		isChosen
			? 'bg-accent shadow-[inset_2px_0_0_var(--primary)]'
			: view.pointedPair === pair.id && 'bg-accent/40',
	)}
	style:min-height={line && view.held?.line === line.id ? `${view.held.height}px` : undefined}
	data-compared={isSame ? 'same' : 'apart'}
	data-pair={pair.id}
	data-block={line ? group?.id : undefined}
	data-line={line?.id}
	{@attach view.inView.row(pair.id)}
>
	<!-- A line that is only being written has no place yet: about where it is thought to stand is shown then. -->
	{#if cut || isEdited}
		<div class="pt-2.5 pr-3 pl-12" aria-hidden="true">
			<LinePicture
				{view}
				line={line ?? extra!.line}
				place={extra?.place ?? undefined}
				found={cut?.words}
				among={isFull ? view.compared?.widest : undefined}
			/>
		</div>
	{/if}
	<div class={columns} role="row" aria-current={isChosen || undefined}>
		<span
			class="text-muted-foreground col-start-1 row-start-1 py-2 pr-2 text-right font-mono text-[0.625rem] leading-[inherit] tabular-nums"
			role={own ? 'rowheader' : 'cell'}>{number ?? ''}</span
		>
		<div
			class={cn(
				'col-start-2 row-start-1 min-w-0 px-3 py-2',
				isWide && 'col-span-2 overflow-x-auto @lg/text:col-span-3 @lg/text:col-start-2',
			)}
			role="cell"
		>
			{#if isEdited && line && group}
				<LineEditor {view} group={group.id} {line} {cells} isPictured={false} {onfollow} />
			{:else if own && own.text !== ''}
				<ComparedText
					line={own}
					{apart}
					written={own.edited ? own : undefined}
					chosenWord={isChosen ? view.focus.chosenWord?.word : undefined}
				/>
			{:else}
				{@render nothing()}
			{/if}
		</div>
		<div
			class={cn('col-start-3 row-start-1 flex justify-center pt-2', isWide && 'hidden')}
			role="cell"
		>
			{#if isEdited}
				<!-- What the person does with it is told by the field's own buttons. -->
			{:else if view.canTake(pair)}
				{@render way(t('compare.take'), ArrowLeft, 'take', () => view.takeOther(pair))}
			{:else if isOnlyHere && line && canChangeLines(view.page)}
				{@render way(t('line.remove'), Trash2, 'drop', drop)}
			{:else if isSettled}
				<Check class="text-success mt-1 size-4" aria-hidden="true" />
			{/if}
		</div>
		<div
			class={cn(
				'bg-muted/60 col-span-2 col-start-2 row-start-2 min-w-0 px-3 py-2',
				isWide
					? '@lg/text:col-span-3 @lg/text:col-start-2'
					: '@lg/text:col-span-1 @lg/text:col-start-4 @lg/text:row-start-1',
			)}
			role="cell"
		>
			{#if other.text !== ''}
				<ComparedText line={{ text: other.text }} apart={other.apart} {written} />
			{:else}
				{@render nothing()}
			{/if}
		</div>
	</div>
</div>
