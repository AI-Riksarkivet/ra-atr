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

	let { words, usual, own }: Asked = $props();

	const isOwn = $derived(own?.words !== undefined);
	const about = $derived(isOwn ? 'own' : usual.isKnown ? 'known' : 'general');
	const description = $derived(
		[t(`prompt.${about}`), own?.asRegions && t('regions.adds')].filter(Boolean).join(' '),
	);
	let field = $state<HTMLTextAreaElement | null>(null);

	function reset(): void {
		engine.askIn(usual.words);
		// The button goes away with this.
		field?.focus();
	}
</script>

<div class="flex flex-col items-start gap-2" data-prompt-field={about}>
	<Field.Root label={t('prompt.label')} {description} class="w-full">
		{#snippet children(control)}
			<Textarea
				{...control}
				bind:ref={field}
				bind:value={() => words, (typed: string) => engine.askIn(typed)}
				disabled={reading.busy}
				placeholder={own?.asRegions ? undefined : t('prompt.none')}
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
