<script lang="ts">
	// Whether the words are looked for, what they mean, or pictures of it, beside the field that it is about.
	import * as ToggleGroup from '@ui-kit/core/toggle-group';
	import { PICTURE_MEANING_SIZE, PICTURE_WORDS_SIZE } from '@ra-atr/reading';
	import { amountOf, megabytes } from '#lib/amounts.ts';
	import { pictureServer } from '#lib/engine/picture-server.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { find } from './find.svelte.ts';
	import { meaning } from './meaning.svelte.ts';

	let {
		isReplacing,
		onleave,
	}: {
		/** A word is being replaced: only that is looked for. */
		isReplacing: boolean;
		/** Another way was chosen, and replacing ends. */
		onleave: () => void;
	} = $props();

	void meaning.seeModel();

	const by = $derived(
		isReplacing ? 'words' : find.isForPictures ? 'pictures' : meaning.isOn ? 'meaning' : 'words',
	);
	function choose(to: string): void {
		if (isReplacing) onleave();
		find.isForPictures = to === 'pictures';
		if (!find.isForPictures) meaning.isOn = to === 'meaning';
	}
	const aboutPictures = $derived(
		[
			t('search.pictures.how'),
			pictureServer.server
				? t('pictures.like.there')
				: t('search.pictures.fetch', {
						size: megabytes(PICTURE_MEANING_SIZE + PICTURE_WORDS_SIZE, getLocale()),
					}),
		].join(' '),
	);
	const about = $derived.by(() => {
		const { isOn, progress } = meaning;
		const isReady = isOn && progress && progress.total > 0 && progress.done === progress.total;
		return [
			t('search.meaning.how'),
			isReady
				? `${amountOf('search.meaning.all', progress.total)}.`
				: t('search.meaning.fetch', { size: megabytes(meaning.model.size, getLocale()) }),
		].join(' ');
	});
</script>

<ToggleGroup.Root
	bind:value={() => by, choose}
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
	<ToggleGroup.Item value="pictures" class="flex-1" {...tip(aboutPictures)}
		>{t('gallery.pictures')}</ToggleGroup.Item
	>
</ToggleGroup.Root>
