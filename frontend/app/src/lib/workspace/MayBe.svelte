<script lang="ts">
	// What an unsure word may be: as it was read, and what else the model had in mind. The one that stands there is marked.
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import { t } from '#lib/i18n.svelte.ts';
	import { EDIT_KEYS, keyOf } from '#lib/keys.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let {
		words,
		now,
		ontake,
	}: { words: readonly string[]; now: string; ontake: (word: string) => void } = $props();
</script>

<div
	class="flex flex-wrap items-center gap-1"
	role="group"
	aria-label={t('word.others')}
	aria-keyshortcuts={keyOf(EDIT_KEYS.other)}
	data-may-be
>
	<span class="text-muted-foreground text-xs" {...tip(t('word.others.about'))}
		>{t('word.others')}</span
	>
	{#each words as word (word)}
		<Button
			size="xs"
			variant="secondary"
			class={word === now ? CHOSEN : ''}
			aria-pressed={word === now}
			onclick={() => ontake(word)}>{word}</Button
		>
	{/each}
	<span class="text-muted-foreground flex items-center gap-1 text-xs whitespace-nowrap"
		><Kbd>Alt ↓</Kbd>{t('word.others.next')}</span
	>
</div>
