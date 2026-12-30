<script lang="ts">
	// What the app does, shown and not only said: a line of the letter that comes with it, and the text that it became. At
	// the first visit it is read before one's eyes (`start.css`).
	import { ArrowRight } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import line from './line.webp';

	/** As the model read it: nothing here is made up. */
	const WORDS = ['att ', 'sända ', 'eder ', 'bref, ', 'jag ', 'har'];
</script>

<div
	class="relative flex max-w-full items-center gap-3 max-md:flex-col [@media(max-height:36rem)]:hidden"
	data-read-line
>
	<span class="relative block overflow-hidden rounded-xs">
		<img
			src={line}
			alt={t('start.line')}
			width="976"
			height="104"
			class="h-10 w-auto"
			draggable="false"
		/>
		<span
			class="border-primary bg-primary/15 absolute inset-y-0.5 rounded-xs border-2 opacity-0"
			data-read-frame
		></span>
	</span>
	<ArrowRight class="size-5 shrink-0 max-md:rotate-90" aria-hidden="true" />
	<p lang="sv" class="text-lg font-medium whitespace-nowrap">
		{#each WORDS as word, i (word)}<span
				class="inline-block whitespace-pre"
				data-read-word
				style:--n={i}>{word}</span
			>{/each}
	</p>
</div>
