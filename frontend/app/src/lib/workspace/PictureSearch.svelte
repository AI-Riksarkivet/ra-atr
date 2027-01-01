<script lang="ts">
	// Over the pictures of a volume: words for what they shall show, or a picture of one's own that they shall be like,
	// how far the model has come, and what they are sorted by. It stays in sight while the pictures are scrolled, and
	// covers none: they begin below it.
	import { untrack } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { Spinner } from '@ui-kit/core/spinner';
	import { toast } from '@ui-kit/core/toast';
	import { ImageUp } from '@lucide/svelte';
	import {
		PICTURE_MEANING_FILES,
		PICTURE_MEANING_SIZE,
		PICTURE_WORDS_FILE,
		PICTURE_WORDS_SIZE,
	} from '@ra-atr/reading';
	import { megabytes } from '#lib/amounts.ts';
	import { pictureServer } from '#lib/engine/picture-server.svelte.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { toLookFor } from './own-picture.ts';
	import { pictureLikeness as likeness, type Brought } from './picture-likeness.svelte.ts';
	import type { VolumePicture } from './volume-pictures.ts';

	let {
		pictures,
		like,
		onfind,
	}: {
		pictures: readonly VolumePicture[];
		/** The one whose like are wanted. */
		like: VolumePicture | undefined;
		onfind: (what: Brought) => Promise<void>;
	} = $props();

	const brought = $derived(likeness.broughtTo(pictures));
	const asked = $derived(typeof brought === 'string' ? brought : null);
	const own = $derived(brought instanceof File ? brought : null);
	/** What is written: what was asked for, until a person writes something else or asks for what is like a picture. */
	let words = $derived(asked ?? '');
	const isOn = $derived((like !== undefined || brought !== null) && likeness.hasNews);

	const how = $derived.by(() => {
		const { looking } = likeness;
		if (!looking) return '';
		if ('percent' in looking) return t('pictures.fetching', { n: looking.percent });
		const done = t('pictures.looking', { n: looking.done, of: looking.of });
		return looking.left ? `${done}, ${looking.left}` : done;
	});

	/** What has to be downloaded first, in MB. */
	let missing = $state({ model: 0, words: 0 });
	$effect(() => {
		// Once it has looked, it is here.
		if (likeness.looking) return;
		const sizeOf = (files: string[], size: number): Promise<number> =>
			howMuchIsKept(files).then(
				(amount) => (amount === 'all' ? 0 : size),
				() => size,
			);
		void Promise.all([
			sizeOf(Object.values(PICTURE_MEANING_FILES), PICTURE_MEANING_SIZE),
			sizeOf([PICTURE_WORDS_FILE], PICTURE_WORDS_SIZE),
		]).then(([model, rules]) => (missing = { model, words: rules }));
	});
	const about = (what: string, size: number): string =>
		[
			what,
			t(pictureServer.server ? 'pictures.like.there' : 'pictures.like.here'),
			!pictureServer.server &&
				size > 0 &&
				t('pictures.suggest.size', { size: megabytes(size, getLocale()) }),
		]
			.filter(Boolean)
			.join(' ');

	function find(event: SubmitEvent): void {
		event.preventDefault();
		const wanted = words.trim();
		if (wanted) void onfind(wanted);
	}
	let input = $state<HTMLInputElement>();
	async function bring(): Promise<void> {
		const file = input?.files?.[0];
		if (!input || !file) return;
		// The same one can be chosen again.
		input.value = '';
		const picture = await toLookFor(file);
		if (picture) await onfind(picture);
		else toast.error(t('pictures.own.none'));
	}
	const shows = (file: File) => (image: HTMLImageElement) => {
		const address = URL.createObjectURL(file);
		image.src = address;
		return () => URL.revokeObjectURL(address);
	};

	/** The field emptied takes back what it did. */
	function write(to: string): void {
		words = to;
		if (!to && untrack(() => asked) !== null) likeness.clear();
	}
</script>

<div
	class="bg-card border-border sticky top-0 z-10 mx-3 mt-3 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border px-3 py-1 text-sm"
	data-like
>
	<form class="flex items-center gap-2" role="search" onsubmit={find}>
		<span aria-hidden="true">{t('pictures.find')}</span>
		<SearchInput
			bind:value={() => words, write}
			label={t('pictures.find')}
			placeholder={t('pictures.find.example')}
			clearLabel={t('search.clear')}
		/>
		<Button
			type="submit"
			variant="secondary"
			size="sm"
			disabled={!words.trim()}
			{...tip(about(t('pictures.find.about'), missing.model + missing.words))}
			>{t('pictures.find.do')}</Button
		>
	</form>
	<input
		bind:this={input}
		type="file"
		accept="image/*"
		class="hidden"
		onchange={bring}
		data-own-picture
	/>
	<Button
		variant="secondary"
		size="sm"
		{...tip(about(t('pictures.own.about'), missing.model))}
		onclick={() => input?.click()}><ImageUp data-icon="inline-start" />{t('pictures.own')}</Button
	>
	{#if own}
		<img class="h-8 max-w-16 rounded-sm object-contain" alt={own.name} {@attach shows(own)} />
	{/if}
	{#if isOn && likeness.looking}<Spinner size="sm" label="" aria-hidden="true" />{/if}
	<span class="min-w-0 flex-1 leading-tight" role="status">
		{#if !isOn}<!-- Nothing to say. -->
		{:else if likeness.looking}{how}
		{:else if likeness.failed}
			<span class="text-destructive-ink"
				>{pictureServer.trouble
					? t('pictures.like.serverFailed')
					: t('pictures.suggest.failed')}</span
			>
		{:else if likeness.isUnseen}
			<span class="text-destructive-ink">{t('pictures.like.unseen')}</span>
		{:else if asked !== null}{t('pictures.find.sorted', { words: asked })}
		{:else if own}{t('pictures.own.sorted')}
		{:else if like}{t('pictures.like.sorted', { n: numberOf(like.page) })}{/if}
	</span>
	{#if isOn && likeness.looking}
		<Button variant="secondary" size="sm" onclick={() => likeness.stop()}>{t('read.stop')}</Button>
	{:else if isOn}
		<Button variant="secondary" size="sm" onclick={() => likeness.clear()}
			>{t('pictures.like.clear')}</Button
		>
	{/if}
</div>
