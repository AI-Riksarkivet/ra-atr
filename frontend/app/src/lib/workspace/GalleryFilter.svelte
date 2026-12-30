<script lang="ts">
	// All that narrows the gallery, in a column beside it: the search, what the pages are to be or have, and how much of it.
	import type { ComponentProps, Snippet } from 'svelte';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import type { Outcome } from '#lib/engine/outcome.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import { isOpen } from '#lib/ui/range-filter/index.ts';
	import type { GalleryState } from './gallery-state.svelte.ts';
	import KindMenu from './KindMenu.svelte';
	import TagMenu from './TagMenu.svelte';
	import TextRanges, { type Measures } from './TextRanges.svelte';

	let {
		id,
		gallery,
		states,
		kinds,
		tags,
		missing,
		spread,
		whole,
		search,
		found,
	}: {
		id: string;
		gallery: GalleryState;
		/** What the pages' reading has come to, and how many pages there are of each. */
		states: readonly {
			value: Outcome;
			label: string;
			count: number;
			tone: ComponentProps<typeof StatusMark>['tone'];
		}[];
		/** On how many pages each kind of region is, and each kind of tag. */
		kinds: ReadonlyMap<string, number>;
		tags: ReadonlyMap<string, number>;
		missing: 'unread' | 'notSent' | null;
		spread: Measures<readonly number[]>;
		/** The same of all pages of the volume. */
		whole: Measures<readonly number[]>;
		/** The field to search the volume in. */
		search: Snippet;
		/** What can be done with what was searched for. */
		found: Snippet;
	} = $props();
</script>

<aside
	{id}
	class="border-sidebar-border bg-sidebar flex w-64 shrink-0 flex-col border-r"
	aria-label={t('filter')}
	data-gallery-filter
>
	<div class="border-sidebar-border flex min-h-11 shrink-0 items-center border-b px-3 py-1">
		{@render search()}
	</div>
	<div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-3">
		{@render found()}
		<div class="flex flex-col gap-1.5">
			{#if states.length > 0}
				<ManyMenu
					label={t('text.status')}
					choices={states.map(({ value, label, count }) => ({ value, name: label, count }))}
					bind:chosen={gallery.show}
					all={t('many.every')}
					data-many="states"
					wide
				>
					{#snippet mark(state)}
						<StatusMark tone={states.find(({ value }) => value === state)?.tone ?? 'neutral'} />
					{/snippet}
				</ManyMenu>
			{/if}
			<!-- One kind alone is no choice. -->
			{#if kinds.size > 1 || gallery.kinds.length > 0}
				<KindMenu label={t('kinds')} found={kinds} bind:asked={gallery.kinds} wide />
			{/if}
			<TagMenu found={tags} bind:asked={gallery.tags} wide />
		</div>
		{#if missing === 'unread' && Object.values(gallery.ranges).every(isOpen)}
			<p class="text-muted-foreground text-xs">{t('filter.certainty.unread')}</p>
		{:else}
			<TextRanges of="page" {missing} {spread} {whole} bind:ranges={gallery.ranges} tall />
		{/if}
	</div>
</aside>
