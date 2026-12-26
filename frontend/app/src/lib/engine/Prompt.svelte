<script lang="ts">
	// What a model on a server is asked, where a person can say it. Many read well only in the words that they were trained
	// with, so the usual ones are always to be had again.
	import { Button } from '@ui-kit/core/button';
	import * as Field from '@ui-kit/core/field';
	import { Textarea } from '@ui-kit/core/textarea';
	import { RotateCcw } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { engine, type Asked } from './engine.svelte.ts';
	import { reading } from './reading.svelte.ts';

	let { words, usual }: Asked = $props();

	const isOwn = $derived(words !== usual.words);
	const about = $derived(isOwn ? 'own' : usual.isKnown ? 'known' : 'general');
	let field = $state<HTMLTextAreaElement | null>(null);

	function reset(): void {
		engine.askIn(usual.words);
		// The button goes away with this.
		field?.focus();
	}
</script>

<details class="group text-xs" data-prompt={about}>
	<summary
		class="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm outline-none focus-visible:ring-2"
		>{[t('prompt'), isOwn && t('prompt.changed')].filter(Boolean).join(' · ')}</summary
	>
	<div class="flex flex-col items-start gap-2 pt-2">
		<Field.Root label={t('prompt.label')} description={t(`prompt.${about}`)} class="w-full">
			{#snippet children(control)}
				<Textarea
					{...control}
					bind:ref={field}
					bind:value={() => words, (typed: string) => engine.askIn(typed)}
					disabled={reading.busy}
					placeholder={t('prompt.none')}
					spellcheck={false}
					class="field-sizing-content max-h-56 font-mono text-xs md:text-xs"
				/>
			{/snippet}
		</Field.Root>
		{#if isOwn}
			<Button
				size="xs"
				variant="secondary"
				disabled={reading.busy}
				onclick={reset}
				data-action="usual-prompt"><RotateCcw data-icon="inline-start" />{t('prompt.reset')}</Button
			>
		{/if}
	</div>
</details>
