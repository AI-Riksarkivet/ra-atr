<script lang="ts">
	// All that narrows what is shown, in a column beside it, with the search on top. The gallery and the search have the same.
	import type { Snippet } from 'svelte';
	import { t } from '#lib/i18n.svelte.ts';

	let {
		id,
		search,
		tools,
		heading,
		menus,
		children,
		...rest
	}: {
		id: string;
		/** The field to search in. */
		search: Snippet;
		/** What else there is to do with the word in the field. */
		tools?: Snippet;
		/** Where the column is always there, and no button names it. */
		heading?: Snippet;
		/** What is chosen out of a list. */
		menus: Snippet;
		/** What is chosen as a range. */
		children: Snippet;
		/** For the tests, and to find it by. */
		'data-gallery-filter'?: true;
		'data-find-filter'?: true;
	} = $props();
</script>

<aside
	{...rest}
	{id}
	class="border-sidebar-border bg-sidebar flex w-64 shrink-0 flex-col border-r"
	aria-label={t('filter')}
>
	<div class="border-sidebar-border flex min-h-11 shrink-0 items-center border-b px-3 py-1">
		{@render search()}
	</div>
	{#if tools}
		<div class="border-sidebar-border flex shrink-0 flex-col gap-2 border-b px-3 py-3">
			{@render tools()}
		</div>
	{/if}
	<div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-3">
		<div class="flex flex-col gap-1.5">{@render heading?.()}{@render menus()}</div>
		{@render children()}
	</div>
</aside>
