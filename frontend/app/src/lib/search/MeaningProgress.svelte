<script lang="ts">
	// How far the search by meaning has come with the pages. Nothing once it is through with them all.
	import { Button } from '@ui-kit/core/button';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { meaning } from './meaning.svelte.ts';

	const said = $derived.by((): string | null => {
		const { isOn, failure, fetched, progress, isBusy } = meaning;
		if (!isOn) return null;
		if (failure) return t(`tags.suggest.${failure}`);
		if (fetched !== null) return t('search.meaning.fetching', { n: Math.floor(fetched) });
		if (!progress || progress.done === progress.total) return null;
		const some = t('search.meaning.some', {
			n: progress.done.toLocaleString(getLocale()),
			total: progress.total.toLocaleString(getLocale()),
		});
		return isBusy && progress.left ? `${some}, ${progress.left}` : some;
	});
</script>

{#if said !== null}
	<div class="flex min-w-0 items-center gap-2 text-xs" data-meaning-progress>
		<p
			class={['min-w-0 truncate tabular-nums', !meaning.failure && 'text-muted-foreground']}
			role={meaning.failure ? 'alert' : undefined}
			{...tip(meaning.failure ? said : t('search.meaning.meanwhile'))}
		>
			{said}
		</p>
		{#if meaning.failure}
			<Button variant="secondary" size="sm" onclick={() => meaning.goOn()}>{t('tryAgain')}</Button>
		{:else if meaning.isStopped}
			<Button variant="secondary" size="sm" onclick={() => meaning.goOn()}
				>{t('search.meaning.goOn')}</Button
			>
		{:else}
			<Button variant="secondary" size="sm" onclick={() => meaning.stop()}>{t('read.stop')}</Button>
		{/if}
	</div>
{/if}
