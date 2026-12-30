<script lang="ts">
	// Whether the words are looked for or what they mean, beside the field that it is about.
	import { MEANING_SIZE } from '@ra-atr/reading';
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { meaning } from './meaning.svelte.ts';

	const about = $derived.by(() => {
		const { isOn, progress } = meaning;
		const isReady = isOn && progress && progress.total > 0 && progress.done === progress.total;
		return [
			t('search.meaning.how'),
			isReady
				? `${amountOf('search.meaning.all', progress.total)}.`
				: t('search.meaning.fetch', { size: megabytes(MEANING_SIZE, getLocale()) }),
		].join(' ');
	});
</script>

<ToggleGroup.Root
	bind:value={() => (meaning.isOn ? 'meaning' : 'words'), (by) => (meaning.isOn = by === 'meaning')}
	label={t('search.by')}
	size="sm"
	class="w-full"
	data-by-meaning
>
	<ToggleGroup.Item value="words" class="flex-1" {...tip(t('search.words.how'))}
		>{t('search.words')}</ToggleGroup.Item
	>
	<ToggleGroup.Item value="meaning" class="flex-1" {...tip(about)}
		>{t('search.meaning')}</ToggleGroup.Item
	>
</ToggleGroup.Root>
