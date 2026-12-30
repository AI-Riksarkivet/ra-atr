<script lang="ts">
	// The switch for the search by meaning, beside the field that it is about.
	import { MEANING_SIZE } from '@ra-atr/reading';
	import { Switch } from '@ui-kit/core/switch';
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

<label
	class="flex shrink-0 cursor-pointer items-center gap-2 px-1.5 text-sm whitespace-nowrap"
	{...tip(about)}
	data-by-meaning
>
	<Switch bind:checked={meaning.isOn} />
	{t('search.meaning')}
</label>
