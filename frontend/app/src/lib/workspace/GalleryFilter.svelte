<script lang="ts">
	// All that narrows the gallery, in a column beside it: the search, what the pages are to be or have, and how much of it.
	import type { ComponentProps, Snippet } from 'svelte';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { TriangleAlert } from '@lucide/svelte';
	import type { Outcome } from '#lib/engine/outcome.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import FilterColumn from '#lib/ui/FilterColumn.svelte';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import { isOpen } from '#lib/ui/range-filter/index.ts';
	import { tip } from '#lib/ui/tips/index.ts';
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
		toCheck,
		missing,
		spread,
		whole,
		search,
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
		/** On how many pages there is a table that is to be checked. */
		toCheck: number;
		missing: 'unread' | 'notSent' | null;
		spread: Measures<readonly number[]>;
		/** The same of all pages of the volume. */
		whole: Measures<readonly number[]>;
		/** The field to search the volume in. */
		search: Snippet;
	} = $props();
</script>

<FilterColumn {id} {search} data-gallery-filter>
	{#snippet menus()}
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
		{#if toCheck > 0 || gallery.toCheck}
			<!-- The tick and its name stand under those of the lists above. -->
			<label
				class="flex h-7 cursor-pointer items-center gap-2 px-2.5 text-sm"
				{...tip(t('gallery.toCheck.about'))}
				data-to-check
			>
				<Checkbox bind:checked={gallery.toCheck} />
				<TriangleAlert class="text-warning size-3.5 shrink-0" aria-hidden="true" />
				<span class="min-w-0 flex-1 truncate">{t('gallery.toCheck')}</span>
				<span class="text-muted-foreground text-xs tabular-nums">{toCheck}</span>
			</label>
		{/if}
	{/snippet}
	{#if missing === 'unread' && Object.values(gallery.ranges).every(isOpen)}
		<p class="text-muted-foreground text-xs">{t('filter.certainty.unread')}</p>
	{:else}
		<TextRanges of="page" {missing} {spread} {whole} bind:ranges={gallery.ranges} tall />
	{/if}
</FilterColumn>
