<script lang="ts">
	// What more can be done with what was searched for, in one row: look for similar words too, and what the page adds.
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { similarIn } from '@ra-atr/document';
	import { t } from '#lib/i18n.svelte.ts';

	let {
		query = $bindable(),
		finds,
		class: className,
		children,
	}: {
		query: string;
		/** Whether anything was found. */
		finds: boolean;
		class?: string;
		/** The other buttons. */
		children?: Snippet | undefined;
	} = $props();

	const similar = $derived(similarIn(query));
</script>

{#if similar || children}
	<div
		class={[
			'text-muted-foreground flex flex-col items-center gap-2 px-4 py-2 text-center text-xs',
			className,
		]}
	>
		{#if similar?.isAsked && finds}
			<p class="max-w-sm text-balance">{t('search.similar.what')}</p>
		{/if}
		<div class="flex flex-wrap justify-center gap-2">
			{#if similar}
				<Button
					variant="secondary"
					size="sm"
					onclick={() => (query = similar.otherwise)}
					data-action={similar.isAsked ? 'without-similar' : 'similar'}
					>{t(similar.isAsked ? 'search.similar.without' : 'search.similar')}</Button
				>
			{/if}
			{@render children?.()}
		</div>
	</div>
{/if}
