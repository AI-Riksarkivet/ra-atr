<script lang="ts">
	// A line that is being corrected, where it stands, under what is written on the page; a table's row has a field for
	// each of its cells. What was written is taken however the person leaves it: with a key, with a click anywhere else,
	// or by closing the page. Escape alone leaves the line as it was. Where a line ends is changed as in any other text:
	// a new one begins at the cursor, and at the beginning of a line it is joined with the one above.
	import { onDestroy, tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { on } from 'svelte/events';
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import { Textarea } from '@ui-kit/core/textarea';
	import { cn } from '@ui-kit/core/utils';
	import { Check, CornerDownLeft, CornerLeftUp, Trash2, X } from '@lucide/svelte';
	import { isSeen, wordRanges, type Range } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { EDIT_KEYS, keyIn, keyOf, type Key } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import type { Line } from '#lib/types.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import LinePicture from './LinePicture.svelte';
	import MayBe from './MayBe.svelte';
	import { cellTexts, rangeOfWord, rowText, wordReadAt } from './pieces.ts';
	import { canChangeLines, remove } from './remove.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		group,
		line,
		cells,
		isPictured = true,
		onfollow,
	}: {
		view: TextView;
		/** The block that the line is in. */
		group: string;
		line: Line;
		/** How many cells it has, where it is a table's row. */
		cells: number | undefined;
		/** What is written on the page stands over the field; not where it is shown there already. */
		isPictured?: boolean;
		onfollow: (target: PageTarget) => void;
	} = $props();

	// It is the editor of the line that it was opened on, also when another page has taken this one's place.
	const own = untrack(() => ({ view, id: line.id, text: line.text, isRow: cells !== undefined }));
	const before = untrack(() => (cells === undefined ? [line.text] : cellTexts(line.text, cells)));
	/** What is written: the line, or each cell of the row. */
	const texts = $state([...before]);
	/** The cell that the person was at has the keyboard first, and the word is marked: what is typed takes its place. */
	const first = untrack(() => view.focus.chosenCell?.cell ?? 0);
	let marked = untrack((): Range | null => {
		if (view.caret !== null) return [view.caret, view.caret];
		const { chosenWord } = view.focus;
		const range = chosenWord?.line === line.id ? wordRanges(line)[chosenWord.word] : undefined;
		if (!range) return null;
		const start = own.isRow ? line.text.lastIndexOf('\t', range[0]) + 1 : 0;
		return [range[0] - start, range[1] - start];
	});
	/** The cell that is being written in. */
	const shown = $derived(
		view.focus.chosenCell?.line === line.id ? view.focus.chosenCell.cell : first,
	);
	/** The model had other words in mind somewhere in the line: their place is kept, for the buttons below not to move. */
	const mayOffer = $derived(!isSeen(line) && !!line.words?.some(({ others }) => others));
	/** What the word may be that the person is at, for as long as it is known which of those that were read it is. */
	const offered = $derived.by(() => {
		const { chosenWord } = view.focus;
		const read = chosenWord?.line === line.id ? line.words?.[chosenWord.word] : undefined;
		if (!mayOffer || !read?.others) return null;
		const cell = own.isRow ? shown : null;
		const text = texts[cell ?? 0];
		const range = rangeOfWord(line, cell, text, chosenWord!.word);
		if (!range) return null;
		return { range, now: text.slice(...range), words: [read.text, ...read.others] };
	});
	/** Where the words are that the model was unsure of, for a person who is at none of them. */
	const unsure = $derived.by(() => {
		if (!mayOffer || offered) return [];
		const words = (line.words ?? []).flatMap(({ others }, word) => (others ? [word] : []));
		return texts.flatMap((text, i) =>
			words.flatMap((word) => {
				const range = rangeOfWord(line, own.isRow ? i : null, text, word);
				return range ? [{ cell: i, range }] : [];
			}),
		);
	});
	const isLate = $derived(shown >= texts.length / 2);
	let done = false;
	/** How often what was written so far was taken while the line was still being corrected. */
	let taken = 0;

	function written(): string {
		if (texts.every((text, i) => text === before[i])) return own.text;
		return own.isRow ? rowText(texts, own.text.split('\t').length) : texts[0];
	}

	function save(go: -1 | 0 | 1): void {
		done = true;
		const next = own.view.save(own.id, written(), go);
		if (next) onfollow(next);
	}

	function cancel(): void {
		done = true;
		for (; taken > 0; taken--) edits.undo(own.view.page);
		own.view.edit(null);
	}

	/** It is no line of the page's: what was written for it goes with it. */
	function drop(): void {
		cancel();
		const next = remove(own.view, { group, line: own.id });
		if (next) onfollow(own.view.choose(next));
	}

	/** The person went elsewhere: what they wrote is taken. */
	function leave(): void {
		if (!done) own.view.keep(own.id, written(), true);
	}

	/** Have these texts in lines of their own, and go on in the last of them. */
	function breakInto(texts: readonly string[], caret?: number): void {
		const next = own.view.breakLine(own.id, texts, caret);
		if (!next) return;
		done = true;
		onfollow(next);
	}

	/** Begin a new line at the cursor. */
	function breakHere(): void {
		const { value, selectionStart, selectionEnd } = editor.querySelector('textarea')!;
		breakInto([value.slice(0, selectionStart), value.slice(selectionEnd)]);
	}

	function joinAbove(): void {
		const next = own.view.joinAbove(own.id, texts[0]);
		if (!next) return;
		done = true;
		onfollow(next);
	}

	/** Several lines that were copied elsewhere are as many here. */
	function onpaste(e: ClipboardEvent & { currentTarget: HTMLTextAreaElement }): void {
		const copied = e.clipboardData?.getData('text/plain') ?? '';
		const lines = copied.split(/[\r\n]+/).filter((line) => line.trim() !== '');
		if (lines.length < 2 || !own.view.canBreak(own.id)) return;
		e.preventDefault();
		const { value, selectionStart, selectionEnd } = e.currentTarget;
		const last = lines.at(-1)!.trimStart();
		breakInto(
			[
				value.slice(0, selectionStart) + lines[0],
				...lines.slice(1, -1),
				last + value.slice(selectionEnd),
			],
			last.length,
		);
	}

	/** Have this word where the person is, and keep it selected: another one takes its place. */
	function take(word: string): void {
		if (!offered) return;
		const field = editor.querySelectorAll('textarea')[own.isRow ? shown : 0];
		field.focus();
		field.setRangeText(word, ...offered.range, 'select');
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}

	/** To the next word that the model was unsure of, or to the first of them again. */
	function toUnsure(): void {
		const fields = [...editor.querySelectorAll('textarea')];
		const at = Math.max(0, fields.indexOf(document.activeElement as HTMLTextAreaElement));
		const caret = fields[at].selectionEnd;
		const next =
			unsure.find(({ cell, range }) => cell > at || (cell === at && range[0] >= caret)) ??
			unsure.at(0);
		if (!next) return;
		fields[next.cell].focus();
		fields[next.cell].setSelectionRange(...next.range);
	}

	function takeOther(): void {
		if (!offered) return toUnsure();
		const { words, now } = offered;
		take(words[(words.indexOf(now) + 1) % words.length]);
	}

	const does: Readonly<Record<keyof typeof EDIT_KEYS, () => void>> = {
		save: () => save(0),
		next: () => save(1),
		before: () => save(-1),
		leave: cancel,
		divide: breakHere,
		join: joinAbove,
		other: takeOther,
	};

	/** The keys that take the person from a row's cell to the one beside it. */
	const BESIDE = { next: 'nextElementSibling', before: 'previousElementSibling' } as const;

	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }): void {
		const key = keyIn(EDIT_KEYS, e);
		// An input method is still composing a letter.
		if (!key || e.isComposing) return;
		const { selectionStart, selectionEnd } = e.currentTarget;
		// Before the first letter Backspace has nothing to take away. A key that is held down stops there.
		if (key === 'join' && (selectionStart > 0 || selectionEnd > 0 || e.repeat)) return;
		if (key === 'other' && !offered && unsure.length === 0) return;
		// In a cell a new line is a blank once it is saved.
		if (own.isRow && (key === 'divide' || key === 'join')) return;
		/** The row's next cell, or the one before: past the last one the keys go on to another row. */
		const cell = key === 'next' || key === 'before' ? e.currentTarget[BESIDE[key]] : null;
		if (cell instanceof HTMLTextAreaElement) {
			cell.focus();
			cell.select();
		} else does[key]();
		e.preventDefault();
		e.stopPropagation();
	}

	const takeFocus: Attachment<HTMLTextAreaElement> = (element) => {
		const end = element.value.length;
		marked ??= [end, end];
		// At once, and not when the rows round it have moved: a person who types on after Tab would lose the first letters,
		// or press the page's own keys with them.
		element.focus({ preventScroll: true });
		element.setSelectionRange(...marked);
		void tick().then(() => bringIntoView(element.closest('[role=treeitem]') ?? element));
	};

	let editor: HTMLElement;

	/** The word that the person is at is shown on the page, for as long as the words are the ones that were read there. */
	function seeWord(): void {
		const field = document.activeElement;
		if (!(field instanceof HTMLTextAreaElement) || !editor.contains(field)) return;
		const { value, selectionStart, selectionEnd, dataset } = field;
		// Where the field had the caret to begin with says nothing.
		if (marked && selectionStart === marked[0] && selectionEnd === marked[1]) return;
		marked = null;
		const cell = dataset.cell === undefined ? null : Number(dataset.cell);
		const word = wordReadAt(line, cell, value, [selectionStart, selectionEnd]);
		if (word === (own.view.focus.chosenWord?.word ?? null)) return;
		const target = own.view.choose({
			group,
			line: own.id,
			cell: cell === null ? null : { line: own.id, cell },
			word: word === null ? null : { line: own.id, word },
		});
		if (word !== null) onfollow(target);
	}

	/** The window is closed or put away, maybe for good: what was written so far is kept, and the field stays open. */
	function putAway(): void {
		if (!done && own.view.keep(own.id, written(), true)) taken++;
	}

	onDestroy(() => {
		leave();
		own.view.makeRoom(own.id, null);
	});
	$effect(() => on(document, 'selectionchange', seeWord));
	$effect(() => on(window, 'pagehide', putAway));
	$effect(() => on(document, 'visibilitychange', () => document.hidden && putAway()));
</script>

{#snippet tool(
	{ label, short, about }: { label: string; short: string; about: string },
	Icon: typeof CornerDownLeft,
	key: Key,
	onclick: () => void,
	isOff = false,
)}
	<Button
		size="xs"
		variant="ghost"
		class="@max-md/editor:w-6 @max-md/editor:px-0"
		aria-label={label}
		aria-keyshortcuts={keyOf(key)}
		aria-disabled={isOff}
		{...tip(about)}
		onclick={() => !isOff && onclick()}
		><Icon /><span class="@max-md/editor:sr-only">{short}</span></Button
	>
{/snippet}

<div
	bind:this={editor}
	class={cn(
		'flex flex-1 flex-col',
		own.isRow ? 'min-w-min' : '@container/editor min-w-0 gap-1.5 py-1 pr-4',
	)}
	onfocusout={({ currentTarget, relatedTarget }) => {
		if (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return;
		// Another window has the keyboard for a while: the line is still being corrected.
		if (!document.hasFocus()) return;
		leave();
		if (own.view.editing === own.id) own.view.edit(null);
	}}
>
	{#if own.isRow}
		<!-- What the other rows have beside their cells stays free, for the columns to stand under theirs. -->
		<div
			class="grid pr-22 text-sm"
			style:grid-template-columns={own.view.columnsOf(group)}
			role="group"
			aria-label={t('row.edit')}
		>
			<!-- Above its cell, and towards the middle of the row, where there is room for more than the cell is wide. -->
			{#if isPictured}
				<div
					class="row-start-1 px-1 py-1.5"
					style:grid-column={isLate ? `1 / ${shown + 2}` : `${shown + 1} / -1`}
				>
					<LinePicture {view} {line} atEnd={isLate} />
				</div>
			{/if}
			{#each texts as _, i (i)}
				<Textarea
					bind:value={texts[i]}
					rows={1}
					class="border-border hover:border-border focus-visible:ring-primary relative row-start-2 field-sizing-content min-h-8 resize-none rounded-none border-y-0 border-l-0 px-2 py-1 text-sm leading-6 focus-visible:z-1 focus-visible:ring-2 focus-visible:ring-inset"
					aria-label={t('cell.is', { n: i + 1, total: texts.length })}
					data-cell={i}
					oninput={() => own.view.makeRoom(own.id, written())}
					onfocus={() => {
						// Come to by one of its words, it is that which is chosen.
						if (view.focus.chosenCell?.line === own.id && shown === i) return;
						onfollow(own.view.choose({ group, line: own.id, cell: { line: own.id, cell: i } }));
					}}
					{onkeydown}
					{@attach i === first && takeFocus}
				/>
			{/each}
		</div>
	{:else}
		{#if isPictured}<LinePicture {view} {line} />{/if}
		<Textarea
			bind:value={texts[0]}
			rows={1}
			class="field-sizing-content min-h-8 resize-none py-1 text-sm leading-6"
			aria-label={t('line.edit')}
			{onkeydown}
			{onpaste}
			{@attach takeFocus}
		/>
	{/if}
	{#if mayOffer}
		<!-- What is pressed here leaves the keyboard in the field, too. -->
		<div
			class={cn('flex min-h-6 items-center', own.isRow && 'sticky left-8 w-fit px-2 pt-1')}
			role="presentation"
			onmousedown={(e) => e.preventDefault()}
		>
			{#if offered}
				<MayBe words={offered.words} now={offered.now} ontake={take} />
			{:else if unsure.length > 0}
				<Button
					size="xs"
					variant="secondary"
					aria-keyshortcuts={keyOf(EDIT_KEYS.other)}
					onclick={toUnsure}
					data-action="to-unsure"
					>{amountOf('word.unsure', unsure.length)}<Kbd aria-hidden="true">Alt ↓</Kbd></Button
				>
			{/if}
		</div>
	{/if}
	<!-- The buttons leave the keyboard in the field until they are pressed: Safari would say that the field was left. -->
	<div
		class={cn(
			'flex flex-wrap items-center gap-1',
			own.isRow && 'border-border sticky left-8 w-fit gap-x-3 border-t px-2 py-1',
		)}
		role="presentation"
		onmousedown={(e) => e.preventDefault()}
	>
		<Button size="xs" onclick={() => save(0)}><Check />{t('save')}</Button>
		<Button size="xs" variant="secondary" onclick={cancel}><X />{t('cancel')}</Button>
		{#if own.view.canBreak(own.id)}
			{@render tool(
				{ label: t('line.new'), short: t('line.new.short'), about: t('line.new.about') },
				CornerDownLeft,
				EDIT_KEYS.divide,
				breakHere,
			)}
			{@render tool(
				{ label: t('line.join'), short: t('line.join.short'), about: t('line.join.about') },
				CornerLeftUp,
				EDIT_KEYS.join,
				joinAbove,
				!own.view.canJoin(own.id),
			)}
		{/if}
		{#if canChangeLines(own.view.page)}
			<Button
				size="icon-xs"
				variant="ghost"
				aria-label={t('line.remove')}
				onclick={drop}
				data-line-action="remove"><Trash2 /></Button
			>
		{/if}
		<span class="text-muted-foreground ml-auto flex items-center gap-1 text-xs">
			<Kbd>Tab</Kbd>{t(own.isRow ? 'cell.next' : 'line.next')}
		</span>
	</div>
</div>
