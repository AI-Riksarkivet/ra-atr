<script lang="ts">
	// What one of two texts has for a line, with the words marked that the other one has otherwise, and in them the letters.
	// After it stands the mark of a line that a person has written, as in the list of lines.
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { cellsOf, piecesOf, type Apart } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';
	import type { Line } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { correctedInWords } from './line-in-words.ts';

	let {
		line,
		apart,
		written,
		chosenWord,
	}: {
		/** With its words, where they are to be lit on the page. */
		line: Pick<Line, 'text'> & Partial<Pick<Line, 'words' | 'placed'>>;
		apart: readonly Apart[];
		/** The line, where a person has written it or a part of it. */
		written: Line | undefined;
		/** The word that is chosen, by its place in the line's `words`. */
		chosenWord?: number;
	} = $props();

	/**
	 * Of a word that is another one altogether there are no letters to point out; and several of them beside each other are
	 * one place that differs.
	 */
	const marked = $derived.by((): Apart[] => {
		const all: Apart[] = [];
		for (const { range, letters } of apart) {
			const [start, end] = range;
			const others = letters.reduce((sum, [from, to]) => sum + to - from, 0);
			const before = all.at(-1);
			if (others <= (end - start) / 2) all.push({ range, letters });
			else if (before?.letters.length === 0 && /^ *$/.test(line.text.slice(before.range[1], start)))
				before.range = [before.range[0], end];
			else all.push({ range: [start, end], letters: [] });
		}
		return all;
	});
	const cells = $derived(cellsOf(piecesOf(line, [], marked), line.text.split('\t').length));
</script>

<!-- Between two cells the line may be broken, before it is in a word. -->
{#snippet divider()}<span class="text-muted-foreground/60 px-1.5">│</span><wbr />{/snippet}

<span class="wrap-anywhere whitespace-pre-wrap"
	>{#each cells as pieces, i (i)}{#if i > 0}{@render divider()}{/if}{#each pieces as { text, apart, word, placed }, j (j)}{#if apart || placed}<svelte:element
					this={apart ? 'mark' : 'span'}
					class={[
						apart === 'letters' && 'bg-highlight font-semibold text-black',
						placed && word === chosenWord && 'outline-primary outline-2',
					]}
					data-word={placed ? word : undefined}>{text}</svelte:element
				>{:else}{text}{/if}{/each}{/each}</span
>{#if written}<span
		role="img"
		class="ml-2 inline-flex align-middle"
		aria-label={t('is.corrected')}
		{...tip(correctedInWords(written))}
	><StatusMark size="sm" tone="accent" /></span>{/if}
