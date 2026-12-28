<script lang="ts">
	// What was read on a page, block by block and line by line. Whatever is pointed at here lights up on the page, and the
	// other way round. A word, a line or a region can be chosen, with the pointer or by keys, and any stretch of the text be
	// marked: the chat's model is told of it. Over the text is the search in it.
	import { Button } from '@ui-kit/core/button';
	import { ClassMark } from '@ui-kit/core/class-mark';
	import * as Popover from '@ui-kit/core/popover';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { ChevronDown, ChevronUp, CircleQuestionMark } from '@lucide/svelte';
	import {
		cellOfWords,
		cellsOf,
		certaintyOf,
		certaintyOver,
		classKey,
		isHeading,
		isTable,
		piecesOf,
		similarIn,
		type Line,
		type LineGroup,
		type Page,
		type Piece,
	} from '@ra-atr/document';
	import {
		AS_DESIGNED,
		targetOf,
		type MarkLook,
		type PageFocus,
		type PageTarget,
	} from '@ra-atr/page-viewer';
	import { blockColour } from '@ra-atr/page-viewer/light';
	import type { Selected } from './choice.ts';
	import type { Search } from './search.svelte.ts';
	import type { Words } from './words.ts';

	let {
		words,
		page,
		open,
		focus,
		pointedOut,
		look,
		search,
		nameOf,
		onchoose,
		onselect,
		onstep,
	}: {
		words: Words;
		page: Page;
		/** Which of the scan's pages it is. */
		open: number;
		focus: PageFocus;
		/** What the chat's model points out: it is marked like what is searched for. */
		pointedOut: PageTarget | null;
		look: MarkLook;
		search: Search;
		nameOf: (group: LineGroup) => string;
		onchoose: (target: PageTarget) => void;
		/** Some of the text was marked, or none is any more. */
		onselect: (selected: Selected | null) => void;
		/** To the next place of what is searched for, or to the one before. */
		onstep: (by: 1 | -1) => void;
	} = $props();

	let list: HTMLElement;

	const byId = $derived(new Map(page.lines.map((line) => [line.id, line])));
	const linesOf = ({ lineIds }: LineGroup): Line[] => lineIds.flatMap((id) => byId.get(id) ?? []);
	const percent = (certainty: number | null): string | null =>
		certainty === null ? null : `${Math.round(certainty)} %`;

	/** Whether whoever read the page says how sure it was. */
	const isSaid = $derived(page.lines.some((line) => certaintyOf(line) !== null));
	const sought = $derived(search.query.trim());
	const similar = $derived(similarIn(sought));
	/** What is to be said of the search, where there is more to it than its places. */
	const said = $derived.by(() => {
		const isFound = search.finds.length > 0;
		if (!sought || (isFound && !similar?.isAsked)) return '';
		if (isFound) return words.aboutSimilar;
		return similar?.isAsked ? words.notLike(similar.otherwise) : words.notFound(sought);
	});

	/** How a line, or the head of a region, looks for what the person has chosen or points at, and what is pointed out. */
	const lookOf = (isChosen: boolean, isHovered: boolean, isPointedOut: boolean) => [
		isChosen ? 'bg-accent' : isPointedOut ? 'bg-highlight/25' : isHovered && 'bg-accent/50',
	];
	const lookOfLine = ({ id }: Line) =>
		lookOf(focus.chosenLine === id, focus.hoveredLine === id, pointedOut?.line === id);
	const lookOfHead = ({ id }: LineGroup) =>
		lookOf(
			focus.chosenGroup === id,
			focus.hoveredGroup === id,
			pointedOut?.group === id && pointedOut.line === null,
		);

	const rowOf = (line: number): string => `line-${line}`;
	const rows = $derived(page.groups.flatMap(({ id, lineIds }) => [id, ...lineIds.map(rowOf)]));
	/** The Tab key comes to one row, the arrows go on from there: it is the one that had the keyboard last. */
	let held = $state<string | null>(null);
	const stop = $derived(held !== null && rows.includes(held) ? held : rows[0]);

	/** The text is moved by itself, and not with `scrollIntoView`: that would move the chat too. */
	function comeIntoSight(row: HTMLElement | null | undefined): void {
		if (!row) return;
		const [box, frame] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
		if (box.top >= frame.top && box.bottom <= frame.bottom) return;
		list.scrollTop += box.top - frame.top - list.clientHeight / 3;
	}
	const lineRow = (line: number) => list.querySelector<HTMLElement>(`[data-line="${line}"]`);

	/** Brings a line or a region into sight. */
	export function show({ group, line }: PageTarget): void {
		comeIntoSight(
			line === null ? list.querySelector<HTMLElement>(`[data-block="${group}"]`) : lineRow(line),
		);
	}

	/** What was chosen on the page comes into sight here. */
	$effect(() => {
		const { chosenLine: line, chosenGroup: group } = focus;
		if (line !== null || group !== null) show({ group: group ?? '', line });
	});
	/** So does the first of what is searched for, before anybody has gone to it. */
	$effect(() => {
		const first = search.at < 0 && search.finds.find((find) => find.page === open);
		if (first) comeIntoSight(lineRow(first.line));
	});

	/** The arrows go from row to row; Enter and the space bar press the button that each row begins with. */
	function onkeydown(e: KeyboardEvent): void {
		const all = [...list.querySelectorAll<HTMLElement>('[data-row]')];
		const at = all.indexOf(document.activeElement as HTMLElement);
		const ways: Record<string, number> = {
			ArrowDown: at + 1,
			ArrowUp: at - 1,
			Home: 0,
			End: all.length - 1,
		};
		const to = ways[e.key];
		if (at < 0 || to === undefined) return;
		e.preventDefault();
		const row = all[Math.max(0, Math.min(to, all.length - 1))]!;
		row.focus({ preventScroll: true });
		comeIntoSight(row);
	}

	/** A drag over the text marks it: that is what is meant then, and not the line that it ends on. */
	function onselectionchange(): void {
		const marked = getSelection();
		const isHere = !!marked && list.contains(marked.anchorNode) && list.contains(marked.focusNode);
		const text = isHere && !marked.isCollapsed ? marked.toString().trim() : '';
		if (!text) return onselect(null);
		const lines = [...list.querySelectorAll<HTMLElement>('[data-line]')].filter((row) =>
			marked!.containsNode(row, true),
		);
		onselect({ text, lines: lines.map(({ dataset }) => Number(dataset.line)) });
	}
</script>

<svelte:document {onselectionchange} />

{#snippet written(line: Line, pieces: readonly Piece[], current: number, isAlone = false)}
	{#each pieces as { text, word, placed, unsure, found }, i (i)}
		{const isLit = $derived(placed && !isAlone)}
		{const isAt = (ref: { line: number; word: number } | null) =>
			isLit && ref?.line === line.id && ref.word === word}
		{#if word === undefined && found === undefined}{text}{:else}<svelte:element
				this={found === undefined ? 'span' : 'mark'}
				class={[
					found !== undefined && 'bg-highlight/45 rounded-[2px] text-inherit',
					unsure !== undefined &&
						'decoration-warning underline decoration-dotted decoration-2 underline-offset-4',
					isAt(focus.chosenWord) ? 'bg-primary/25' : isAt(focus.hoveredWord) && 'bg-primary/15',
					found !== undefined && found === current && 'outline-primary outline-2',
				]}
				title={unsure === undefined ? undefined : words.sure(Math.round(unsure * 100))}
				data-word={placed ? word : undefined}
				data-unsure={unsure === undefined ? undefined : ''}>{text}</svelte:element
			>{/if}{/each}
{/snippet}

{#snippet number(group: LineGroup, line: Line)}
	<!-- Drawn from the attribute, it is nothing that can be copied with the text. -->
	<button
		type="button"
		class="border-border text-muted-foreground/85 hover:text-foreground focus-visible:ring-ring block h-full w-full min-w-9 cursor-pointer border-r py-1 pr-1.5 text-right font-mono text-[0.625rem] leading-6 tabular-nums outline-none before:content-[attr(data-number)] focus-visible:ring-2 focus-visible:ring-inset"
		aria-label={words.line(line.id + 1)}
		aria-pressed={focus.chosenLine === line.id}
		tabindex={stop === rowOf(line.id) ? 0 : -1}
		onclick={(e) => {
			e.stopPropagation();
			onchoose({ group: group.id, line: line.id });
		}}
		onfocus={() => (held = rowOf(line.id))}
		data-number={line.id + 1}
		data-row
	></button>
{/snippet}

{#if page.lines.length > 0}
	<div
		class="border-border @container/find flex h-9 shrink-0 items-center gap-1 border-b pr-2 pl-1 text-xs"
	>
		<div
			class="min-w-0 flex-1"
			role="presentation"
			onkeydown={(e) => {
				if (e.key !== 'Enter' || e.isComposing) return;
				e.preventDefault();
				onstep(e.shiftKey ? -1 : 1);
			}}
		>
			<SearchInput
				bind:value={search.query}
				label={words.search}
				clearLabel={words.clear}
				title={words.searchHow}
				size="sm"
				class="w-full"
				data-search
			/>
		</div>
		{#if sought}
			{const { finds, at } = $derived(search)}
			<span class="text-muted-foreground shrink-0 px-1 tabular-nums" data-finds
				>{at < 0 ? finds.length : words.place(at + 1, finds.length)}</span
			>
			{#if finds.length > 0}
				<div class="flex shrink-0">
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={words.placeBefore}
						title={words.placeBefore}
						onclick={() => onstep(-1)}
						data-action="place-before"><ChevronUp /></Button
					>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={words.nextPlace}
						title={words.nextPlace}
						onclick={() => onstep(1)}
						data-action="next-place"><ChevronDown /></Button
					>
				</div>
			{/if}
		{/if}
		{#if isSaid}
			<!-- Over the column at the end of the lines: what its figures are. -->
			<Popover.Root>
				<Popover.Trigger
					class="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex h-5 shrink-0 cursor-help items-center gap-1 rounded-sm px-1 outline-none focus-visible:ring-2"
					aria-label={words.confidence}
					data-about-confidence
					><span class={sought && '@max-[24rem]/find:hidden'}>{words.confidence}</span
					><CircleQuestionMark class="size-3" /></Popover.Trigger
				>
				<Popover.Content align="end" class="w-72 p-3 text-xs leading-5"
					>{words.aboutConfidence}</Popover.Content
				>
			</Popover.Root>
		{/if}
	</div>
	<!-- It is there all the time: what comes into it is read out. -->
	<div
		class={said
			? 'border-border text-muted-foreground flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 text-xs'
			: 'sr-only'}
	>
		<p role="status">{said}</p>
		{#if said && similar}
			<Button
				variant="secondary"
				size="xs"
				onclick={() => (search.query = similar.otherwise)}
				data-action={similar.isAsked ? 'without-similar' : 'similar'}
				>{similar.isAsked ? words.withoutSimilar : words.similar}</Button
			>
		{/if}
	</div>
{/if}

<div
	bind:this={list}
	class="relative min-h-0 flex-1 overflow-y-auto pb-3"
	style:--highlight={look.words.colour === AS_DESIGNED.words.colour ? undefined : look.words.colour}
	role="region"
	aria-label={words.text}
	data-text
>
	<div
		role="presentation"
		onclick={({ target }) => {
			const hit = getSelection()?.isCollapsed ? targetOf(target) : null;
			if (hit) onchoose(hit);
		}}
		{onkeydown}
		onpointerover={({ target }) => focus.point(targetOf(target))}
		onpointerleave={() => focus.point(null)}
		onfocusin={({ target }) => focus.point(targetOf(target))}
		onfocusout={() => focus.point(null)}
	>
		{#each page.groups as group, g (group.id)}
			{const lines = $derived(linesOf(group))}
			{const name = $derived(nameOf(group))}
			{const certainty = $derived(percent(certaintyOver(lines)))}
			<section aria-label="{g + 1} {name}">
				<button
					type="button"
					class={[
						'focus-visible:ring-ring hover:bg-accent/50 flex h-9 w-full cursor-pointer items-center gap-2 px-3 text-left outline-none select-none focus-visible:ring-2 focus-visible:ring-inset',
						lookOfHead(group),
					]}
					aria-pressed={focus.chosenGroup === group.id}
					tabindex={stop === group.id ? 0 : -1}
					onfocus={() => (held = group.id)}
					data-block={group.id}
					data-row
				>
					<ClassMark colour={blockColour(classKey(group.blockClass), look.areas)} number={g + 1} />
					<span class="min-w-0 truncate text-sm">{name}</span>
					<span class="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums"
						>{#if lines.length > 0}{[words.lines(lines.length), certainty && lines.length > 1 && words.average]
								.filter(Boolean)
								.join(' · ')}{/if}</span
					>
					{#if certainty}
						<span class="text-muted-foreground w-9 shrink-0 text-right text-xs tabular-nums"
							>{certainty}</span
						>
					{/if}
				</button>
				{#if isTable(group) && lines.length > 0}
					{const cells = $derived(Math.max(...lines.map(({ text }) => text.split('\t').length)))}
					<div class="overflow-x-auto pb-3">
						<table class="border-border border-y text-sm">
							<tbody>
								{#each lines as line (line.id)}
									{const found = $derived(search.inLine(open, line.id))}
									{const cellOf = $derived(cellOfWords(line.text))}
									<tr class={lookOfLine(line)} data-block={group.id} data-line={line.id}>
										<th scope="row" class="h-px p-0 align-top font-normal"
											>{@render number(group, line)}</th
										>
										{#each cellsOf(piecesOf(line, found.ranges), cells) as cell, i (i)}
											<td
												class={[
													'border-border cursor-pointer border px-2 py-1 align-top',
													focus.chosenCell?.line === line.id &&
														focus.chosenCell.cell === i &&
														'bg-primary/20',
												]}
												data-cell={i}
												>{@render written(
													line,
													cell,
													found.current,
													cellOf.filter((other) => other === i).length === 1,
												)}</td
											>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}
					{#each lines as line (line.id)}
						{const sure = $derived(percent(certaintyOf(line)))}
						{const found = $derived(search.inLine(open, line.id))}
						<div
							class={['flex cursor-pointer items-start gap-2', lookOfLine(line)]}
							data-block={group.id}
							data-line={line.id}
						>
							<div class="shrink-0 self-stretch select-none">{@render number(group, line)}</div>
							<p
								class={[
									'min-w-0 flex-1 py-1 text-sm leading-6 wrap-anywhere whitespace-pre-wrap',
									isHeading(group) && 'font-medium',
								]}
							>
								{@render written(line, piecesOf(line, found.ranges), found.current)}
							</p>
							{#if isSaid}
								<!-- A column as that of the numbers, whatever is in it. -->
								<span
									class="border-border text-muted-foreground w-14 shrink-0 self-stretch border-l py-1 pr-3 text-right text-xs leading-6 tabular-nums select-none"
									>{sure}</span
								>
							{/if}
						</div>
					{/each}
				{/if}
			</section>
		{/each}
	</div>
</div>
