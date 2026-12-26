<script lang="ts">
	// Behind the last find: an offer to look for similar words too, and what these are while they are shown.
	import { Button } from '@ui-kit/core/button';
	import { similarIn } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';

	let {
		query = $bindable(),
		finds,
	}: {
		query: string;
		/** Whether anything was found. */
		finds: boolean;
	} = $props();

	const similar = $derived(similarIn(query));
</script>

{#if similar}
	<div
		class="text-muted-foreground flex flex-col items-center gap-2 px-4 pt-2 pb-4 text-center text-xs"
	>
		{#if similar.isAsked && finds}
			<p class="max-w-sm text-balance">{t('search.similar.what')}</p>
		{/if}
		<Button
			variant="secondary"
			size="sm"
			onclick={() => (query = similar.otherwise)}
			data-action={similar.isAsked ? 'without-similar' : 'similar'}
			>{t(similar.isAsked ? 'search.similar.without' : 'search.similar')}</Button
		>
	</div>
{/if}
