<script lang="ts">
	// What is drawn over the page: its regions alone, or with them the lines, the words, or where the model looked. And
	// whether anything is, and how the marks look.
	import type { Component } from 'svelte';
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
	import { MARKS, MarksLook, type Marks } from '@ra-atr/page-viewer/light';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { look } from './look.svelte.ts';
	import ToolButton from './ToolButton.svelte';
	import ToolGroup from './ToolGroup.svelte';

	let {
		has,
		kinds,
		marks,
		ondraw,
	}: {
		/** What of the page's reading can be drawn over it. */
		has: ReadonlySet<Marks>;
		/** The kinds of block that it has, and how many of each. */
		kinds: ReadonlyMap<string, number>;
		/** What is drawn of it. */
		marks: Marks;
		ondraw: (marks: Marks) => void;
	} = $props();

	const ICONS: Readonly<Record<Marks, Component<LucideProps>>> = {
		regions: LayoutTemplate,
		lines: TextAlignJustify,
		words: WholeWord,
		attention: Focus,
	};

	/** The page reader gives its lines no place of their own: a page that it read is not asked for them. */
	const offered = $derived(MARKS.filter((each) => each !== 'lines' || has.has(each)));
</script>

<ToolGroup>
	<ToggleGroup.Root
		bind:value={() => (look.bare ? '' : marks), (next) => ondraw(next as Marks)}
		label={t('tools.marks')}
		size="sm"
		class="bg-transparent p-0"
	>
		{#each offered as each (each)}
			{const Icon = ICONS[each]}
			{const there = $derived(has.has(each))}
			<ToggleGroup.Item
				value={each}
				{...tip(t(there ? `tools.${each}.what` : `tools.${each}.none`))}
				aria-disabled={!there}
				aria-keyshortcuts={there ? keyOf(PAGE_KEYS[each]) : undefined}
				class={[
					'@max-6xl/tools:w-7 @max-6xl/tools:px-0',
					there
						? 'hover:bg-control data-[state=on]:bg-transparent'
						: 'text-muted-foreground/70 hover:text-muted-foreground/70 cursor-default',
				]}
				data-tool={each}
			>
				<Icon class="size-4" /><span class="@max-6xl/tools:sr-only">{t(`tools.${each}`)}</span>
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
	<span class="bg-border h-4 w-px shrink-0" aria-hidden="true"></span>
	<ToolButton
		label={t(look.bare ? 'tools.bare.off' : 'tools.bare')}
		icon={look.bare ? EyeOff : Eye}
		key={PAGE_KEYS.bare}
		pressed={look.bare}
		onclick={() => (look.bare = !look.bare)}
		data-tool="bare"
	/>
	<MarksLook
		locale={getLocale()}
		bind:look={() => look.markLook, (to) => (look.markLook = to)}
		bind:own={() => look.ownColours, (own) => (look.ownColours = own)}
		found={kinds}
		{marks}
		attention={has.has('attention')}
	/>
</ToolGroup>
