<script lang="ts">
	// The switch for the search by meaning, and how far it has come with the pages. The row is as high at all times: what
	// is found below it does not move.
	import { MEANING_SIZE } from '@ra-atr/reading';
	import { Button } from '@ui-kit/core/button';
	import { Switch } from '@ui-kit/core/switch';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { meaning } from './meaning.svelte.ts';

	const id = $props.id();

	const said = $derived.by((): string[] => {
		const { isOn, failure, fetched, progress, isBusy } = meaning;
		if (!isOn)
			return [
				t('search.meaning.how'),
				t('search.meaning.fetch', { size: megabytes(MEANING_SIZE, getLocale()) }),
			];
		if (failure) return [t(`tags.suggest.${failure}`)];
		if (fetched !== null) return [t('search.meaning.fetching', { n: Math.floor(fetched) })];
		if (!progress || progress.total === 0) return [t('search.meaning.how')];
		const { done, total, left } = progress;
		if (done === total) return [`${amountOf('search.meaning.all', total)}.`];
		const some = t('search.meaning.some', {
			n: done.toLocaleString(getLocale()),
			total: total.toLocaleString(getLocale()),
		});
		return [isBusy && left ? `${some}, ${left}.` : `${some}.`, t('search.meaning.meanwhile')];
	});
</script>

<div
	class="border-border flex h-10 shrink-0 items-center gap-3 border-b px-3 text-sm"
	data-by-meaning
>
	<label class="flex items-center gap-2 whitespace-nowrap">
		<Switch bind:checked={meaning.isOn} aria-describedby={id} />
		{t('search.meaning')}
	</label>
	<p {id} class="text-muted-foreground min-w-0 truncate text-xs tabular-nums">{said.join(' ')}</p>
	{#if meaning.isOn}
		{#if meaning.failure}
			<Button variant="secondary" size="sm" onclick={() => meaning.goOn()}>{t('tryAgain')}</Button>
		{:else if meaning.isStopped}
			<Button variant="secondary" size="sm" onclick={() => meaning.goOn()}
				>{t('search.meaning.goOn')}</Button
			>
		{:else if meaning.isBusy && meaning.progress?.done !== meaning.progress?.total}
			<Button variant="secondary" size="sm" onclick={() => meaning.stop()}>{t('read.stop')}</Button>
		{/if}
	{/if}
</div>
