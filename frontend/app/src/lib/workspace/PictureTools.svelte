<script lang="ts">
	// In the gallery's bar, over the pictures of a volume: which kinds are shown, and a model that suggests what they are.
	import { Button } from '@ui-kit/core/button';
	import { PICTURE_KINDS_FILES, PICTURE_KINDS_SIZE } from '@ra-atr/reading';
	import { Check, Sparkles } from '@lucide/svelte';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';
	import type { GalleryState } from './gallery-state.svelte.ts';
	import KindMenu from './KindMenu.svelte';
	import { pictureSuggestions as suggestions } from './picture-suggestions.svelte.ts';
	import type { Cuts, VolumePicture } from './volume-pictures.ts';

	let {
		volumeId,
		pictures,
		gallery,
		cuts,
	}: {
		volumeId: string;
		pictures: readonly VolumePicture[];
		gallery: GalleryState;
		cuts: Cuts;
	} = $props();

	const found = $derived(
		new Map(
			[...Map.groupBy(pictures, ({ kind }) => kind)].map(([kind, all]) => [kind, all.length]),
		),
	);
	const left = $derived(suggestions.left(pictures).length);
	const suggested = $derived(pictures.filter((picture) => suggestions.of(picture)).length);
	const waits = $derived.by(() => {
		const { looking } = suggestions;
		if (!looking) return '';
		return 'percent' in looking
			? t('pictures.fetching', { n: looking.percent })
			: t('pictures.looking', { n: looking.done, of: looking.of });
	});

	let isKept = $state(false);
	$effect(() => {
		// Once it has looked, it is here.
		if (suggestions.looking) return;
		howMuchIsKept(Object.values(PICTURE_KINDS_FILES)).then(
			(amount) => (isKept = amount === 'all'),
			() => (isKept = false),
		);
	});
	const about = $derived(
		[
			t('pictures.suggest.about'),
			!isKept && t('pictures.suggest.size', { size: megabytes(PICTURE_KINDS_SIZE, getLocale()) }),
		]
			.filter(Boolean)
			.join(' '),
	);
</script>

<KindMenu label={t('pictures.kinds')} {found} bind:asked={gallery.pictureKinds} />
{#if left > 0 || suggestions.looking}
	<WaitButton
		variant="secondary"
		size="sm"
		isWaiting={suggestions.looking !== null}
		{waits}
		{...tip(about)}
		onclick={() => void suggestions.look(pictures, (picture) => cuts.of(picture))}
		data-action="suggest-kinds"
		><Sparkles data-icon="inline-start" />{t('pictures.suggest')}</WaitButton
	>
	{#if suggestions.looking}
		<Button
			variant="secondary"
			size="sm"
			onclick={() => suggestions.stop()}
			data-action="stop-kinds">{t('read.stop')}</Button
		>
	{/if}
{/if}
{#if suggestions.failed}
	<span class="text-destructive-ink text-xs" role="status">{t('pictures.suggest.failed')}</span>
{/if}
<!-- Once they are all there, so that nothing in the bar moves while they come. -->
{#if suggested > 0 && !suggestions.looking}
	<Button
		size="sm"
		{...tip(t('pictures.accept.about'))}
		onclick={() => suggestions.accept(volumeId, pictures)}
		data-action="accept-kinds"
		><Check data-icon="inline-start" />{amountOf('pictures.accept', suggested)}</Button
	>
{/if}
