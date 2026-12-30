<script lang="ts">
	// What the app does, shown and not only said: a line of one of the pages that come with it, the text that it became,
	// and the names in it. At the first visit it is read before one's eyes (`start.css`).
	import { ArrowRight } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { tagColour, tagName } from '#lib/workspace/tags.svelte.ts';
	import line from './line.webp';

	/** As the models read it and marked it: nothing here is made up. */
	const NAMES = [
		{ kind: 'place', words: ['Philipstad'] },
		{ kind: 'date', words: ['d. 25.', 'Martii', '1773.'] },
	];
	/** How many words were read before those of this name. */
	const before = (name: number): number =>
		NAMES.slice(0, name).reduce((sum, { words }) => sum + words.length, 0);
</script>

<div
	class="relative flex max-w-full items-center gap-3 max-md:flex-col [@media(max-height:36rem)]:hidden"
	data-read-line
>
	<span class="relative block overflow-hidden rounded-xs">
		<img
			src={line}
			alt={t('start.line')}
			width="1277"
			height="122"
			class="h-9 w-auto dark:invert"
			draggable="false"
		/>
		<span
			class="bg-primary/20 absolute inset-y-0 left-0 w-full origin-left opacity-0"
			data-read-frame
		></span>
	</span>
	<ArrowRight class="size-5 shrink-0 max-md:rotate-90" aria-hidden="true" />
	<p lang="sv" class="flex gap-2 pb-4 text-lg font-medium whitespace-nowrap">
		{#each NAMES as { kind, words }, i (kind)}
			<span class="relative flex gap-1.5 px-1" style:--tag={tagColour(kind)} style:--name={i}>
				<span
					class="absolute inset-0 origin-left border-b-2 border-(--tag) bg-(--tag)/15"
					aria-hidden="true"
					data-read-tag
				></span>
				{#each words as word, n (word)}
					<span class="relative" data-read-word style:--n={before(i) + n}>{word}</span>
				{/each}
				<span
					class="absolute top-full left-1 flex items-center gap-1 pt-0.5 text-xs font-normal"
					data-read-name
				>
					<span class="size-2 rounded-[2px] bg-(--tag)" aria-hidden="true"></span>{tagName(kind)}
				</span>
			</span>
		{/each}
	</p>
</div>
