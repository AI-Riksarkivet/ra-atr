<script lang="ts">
	// What is drawn over the page: its regions alone, or with them the lines, the words, or where the model looked; or
	// nothing. And in what colours.
	import type { Component } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import {
		Eye,
		EyeOff,
		Focus,
		LayoutTemplate,
		TextAlignJustify,
		WholeWord,
		type LucideProps,
	} from '@lucide/svelte';
	import type { Locale } from '@ra-atr/document';
	import { MARKS, MarksLook, type Marks } from '@ra-atr/page-viewer/light';
	import type { Look } from './look.svelte.ts';
	import type { Words } from './words.ts';

	let {
		words,
		locale,
		look,
		has,
		marks,
		kinds,
	}: {
		words: Words;
		locale: Locale;
		look: Look;
		/** What there is to draw on the page. */
		has: ReadonlySet<Marks>;
		/** What is drawn of it. */
		marks: Marks;
		/** The kinds of region that it has, and how many of each. */
		kinds: ReadonlyMap<string, number>;
	} = $props();

	const ICONS: Readonly<Record<Marks, Component<LucideProps>>> = {
		regions: LayoutTemplate,
		lines: TextAlignJustify,
		words: WholeWord,
		attention: Focus,
	};
	const bare = $derived(look.bare ? words.notBare : words.bare);
</script>

<div class="flex items-center gap-0.5" data-marks>
	{#if has.size > 1}
		<ToggleGroup.Root
			label={words.marks}
			size="sm"
			class="bg-transparent p-0"
			bind:value={
				() => (look.bare ? '' : marks),
				(next) => {
					look.marks = next as Marks;
					look.bare = false;
				}
			}
		>
			{#each MARKS.filter((each) => has.has(each)) as each (each)}
				{const Icon = ICONS[each]}
				<ToggleGroup.Item
					value={each}
					class="hover:bg-control w-7 px-0 data-[state=on]:bg-transparent"
					aria-label={words.mark[each]}
					title={words.mark[each]}
					data-mark={each}><Icon class="size-4" /></ToggleGroup.Item
				>
			{/each}
		</ToggleGroup.Root>
	{/if}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-pressed={look.bare}
		aria-label={bare}
		title={bare}
		onclick={() => (look.bare = !look.bare)}
		data-mark="bare"
		>{#if look.bare}<EyeOff />{:else}<Eye />{/if}</Button
	>
	<MarksLook
		{locale}
		bind:look={look.look}
		bind:own={look.own}
		found={kinds}
		{marks}
		attention={has.has('attention')}
	/>
</div>
