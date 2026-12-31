<script lang="ts">
	// The text of a line: its words, each lit with its place on the page, those that the model doubted underlined, and
	// what was searched for marked. A table's row is cut into its cells, which are lit as a whole: a cell's word lights up
	// in it where it is one of several.
	import { untrack, type Snippet } from 'svelte';
	import { cellOfWords, cellsOf, piecesOf, type Piece } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Line } from '#lib/types.ts';
	import { isHere } from '#lib/ui/answer.svelte.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { leastWidth } from './pieces.ts';
	import { tagColour, tagName } from './tags.svelte.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		line,
		view,
		cells,
		columns,
		as,
	}: {
		line: Line;
		view: TextView;
		/** Of a table's row: how many cells it has. */
		cells?: number;
		/** The columns that they lie in, under those of the other rows; without them they are the cells of an HTML table. */
		columns?: string;
		/** Draws each cell round its text, and has it in view; `least` is the least width that the text asks for. */
		as?: Snippet<[cell: number, text: Snippet, least: string]>;
	} = $props();

	const found = $derived(view.foundIn(line.id));
	const pieces = $derived(piecesOf(line, found.ranges, [], view.tags.suggestedIn(line.id)));
	/** The words of the suggestion that is to be answered. */
	const inHand = $derived(view.tags.inHand?.line === line.id ? view.tags.inHand.tag : undefined);
	/** By word: the cell it stands in. */
	const cellOf = $derived(cells === undefined ? [] : cellOfWords(line.text));

	const focus = $derived(view.focus);
	// Told line by line, so that of a long table only the rows are drawn anew that something changes in.
	const own = <Ref extends { line: number }>(ref: Ref | null): Ref | null =>
		ref?.line === line.id ? ref : null;
	const pointedWord = $derived(own(focus.hoveredWord)?.word);
	const chosenWord = $derived(own(focus.chosenWord)?.word);
	const pointedCell = $derived(own(focus.hoveredCell)?.cell);
	const chosenCell = $derived(own(focus.chosenCell)?.cell);

	/** Not where it has just taken its editor's place under a press: nothing may move until that is over. */
	const comeIntoView = (element: Element): void => {
		if (untrack(() => view.held)?.line !== line.id) bringIntoView(element);
	};

	/** What else the model had in mind for the word. */
	function maybe(word = -1): string | undefined {
		const others = line.words?.[word]?.others;
		return others && t('word.maybe', { words: others.join(', ') });
	}

	const lookOf = (cell: number) => [
		'border-border cursor-pointer scroll-mr-24 scroll-ml-12 px-2 py-1 outline-primary -outline-offset-2 transition-colors duration-(--duration-fast)',
		cell === chosenCell ? 'bg-secondary outline-2' : cell === pointedCell && 'bg-primary/15',
	];
</script>

{#snippet written(all: readonly Piece[], isAlone = false)}
	{#each all as { text, word, placed, unsure, tag, suggested, found: find }, i (i)}
		{const kind = $derived(tag ?? suggested)}
		<!-- The space between two words is of the word before it. -->
		{const at = $derived(word ?? all[i - 1]?.word ?? -1)}
		{const isInHand = $derived(!!suggested && !!inHand && inHand.from <= at && at < inHand.to)}
		{const isCurrent = $derived(find !== undefined && find === found.current)}
		{const isLit = $derived(placed && !isAlone)}
		{#if word === undefined && find === undefined && !kind}{text}{:else}<svelte:element
				this={find === undefined ? 'span' : 'mark'}
				data-word={placed ? word : undefined}
				data-tag={tag}
				data-suggested={suggested}
				data-in-hand={isInHand || undefined}
				data-chosen={(isLit && word === chosenWord) || undefined}
				style:--tag={kind && tagColour(kind)}
				{...tip(
					[
						tag && tagName(tag),
						suggested && t('tags.maybe', { kind: tagName(suggested) }),
						unsure !== undefined && t('word.sure', { n: Math.round(unsure * 100) }),
						unsure !== undefined && maybe(word),
					]
						.filter(Boolean)
						.join('. ') || undefined,
				)}
				class={[
					'transition-[color,background-color,background-size] duration-(--duration-slow)',
					'bg-linear-to-r from-(--tag)/15 to-(--tag)/15 bg-size-[0%_100%] bg-no-repeat',
					unsure !== undefined &&
						'decoration-warning underline decoration-dotted decoration-2 underline-offset-4',
					// Painted on, as with a marker, when a person has tagged it.
					tag && 'border-b-2 border-(--tag) bg-size-[100%_100%]',
					suggested && 'border-b-2 border-dashed border-(--tag)',
					isInHand && 'bg-(--tag)/25',
					placed && 'cursor-pointer',
					cells !== undefined && 'scroll-mr-24 scroll-ml-12',
					isLit && word === chosenWord
						? 'bg-primary/25'
						: isLit && word === pointedWord && 'bg-primary/15',
					isCurrent && 'outline-primary outline-2',
				]}
				{@attach isCurrent && isHere}
				{@attach find !== undefined && view.isBrought && isHere}
				{@attach !as && (isCurrent || (placed && word === chosenWord)) && comeIntoView}>{text}</svelte:element
			>{/if}
	{/each}
{/snippet}

{#if cells === undefined}{@render written(pieces)}{:else}
	{#snippet cell(i: number, its: readonly Piece[])}
		{@render written(its, cellOf.filter((other) => other === i).length === 1)}
	{/snippet}
	{#if as}
		{#each cellsOf(pieces, cells) as its, i (i)}
			{#snippet text()}{@render cell(i, its)}{/snippet}
			{@render as(i, text, leastWidth(its))}
		{/each}
	{:else if columns === undefined}
		{#each cellsOf(pieces, cells) as its, i (i)}
			<td
				class={['border align-top', lookOf(i)]}
				style:min-width={leastWidth(its)}
				data-cell={i}
				{@attach i === chosenCell && comeIntoView}>{@render cell(i, its)}</td
			>
		{/each}
	{:else}
		<span class="grid h-full" style:grid-template-columns={columns}>
			{#each cellsOf(pieces, cells) as its, i (i)}
				<!-- The space is not seen: it keeps the words of two cells apart where the text is taken without its columns. -->
				{i > 0 ? ' ' : ''}<span
					class={['min-w-0 border-r wrap-anywhere last:border-r-0', lookOf(i)]}
					data-cell={i}
					{@attach i === chosenCell && comeIntoView}>{@render cell(i, its)}</span
				>
			{/each}
		</span>
	{/if}
{/if}
