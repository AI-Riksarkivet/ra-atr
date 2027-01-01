<script lang="ts">
	// The models that the app has besides the one that reads: there is nothing to choose, but a person can see that they
	// are there, what each is for, when it is loaded, and whether it has been downloaded.
	import { onMount } from 'svelte';
	import {
		PICTURE_KINDS_FILES,
		PICTURE_KINDS_SIZE,
		PICTURE_MEANING_FILES,
		PICTURE_MEANING_SIZE,
		PICTURE_WORDS_SIZE,
		TAGGER_FILES,
		TAGGER_SIZE,
	} from '@ra-atr/reading';
	import { Check } from '@lucide/svelte';
	import { megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';
	import { meaning } from '#lib/search/meaning.svelte.ts';
	import { FINDER_FILES, FINDERS_SIZE, type Licence } from '#lib/model-config.ts';
	import ModelPage from './ModelPage.svelte';
	import { pictureServer } from './picture-server.svelte.ts';

	const id = $props.id();
	const MODELS = $derived([
		{ what: 'finders', files: FINDER_FILES, size: FINDERS_SIZE, licences: ['AGPL-3.0', 'MIT'] },
		{ what: 'tags', files: TAGGER_FILES, size: TAGGER_SIZE, licences: ['Apache-2.0'] },
		{
			what: 'pictures',
			files: PICTURE_KINDS_FILES,
			size: PICTURE_KINDS_SIZE,
			licences: ['Apache-2.0'],
		},
		{
			what: 'likeness',
			files: PICTURE_MEANING_FILES,
			size: PICTURE_MEANING_SIZE,
			licences: ['Apache-2.0'],
		},
		{
			what: 'meaning',
			files: meaning.model.files,
			size: meaning.model.size,
			licences: [meaning.model.id === 'saga' ? 'Apache-2.0' : 'MIT'],
		},
	] as const satisfies readonly { licences: readonly Licence[]; [more: string]: unknown }[]);

	/** Whose files these are on Hugging Face, from a file's address. */
	const repoOf = (url: string): string => new URL(url).pathname.split('/resolve/')[0]!.slice(1);

	let kept = $state.raw<readonly string[]>([]);
	onMount(async () => {
		// Which one it is hangs on the graphics card.
		await meaning.seeModel();
		const amounts = await Promise.all(
			MODELS.map(({ files }) => howMuchIsKept(Object.values(files)).catch(() => 'none')),
		);
		kept = MODELS.flatMap(({ what }, i) => (amounts[i] === 'all' ? [what] : []));
	});
</script>

<section class="flex flex-col gap-1.5" aria-labelledby={id} data-small-models>
	<h3 {id} class="px-3 text-sm font-medium">{t('small')}</h3>
	<ul class="divide-border border-border flex flex-col divide-y rounded-lg border">
		{#each MODELS as { what, files, size, licences } (what)}
			<li
				class="grid grid-cols-[minmax(0,1fr)_8rem] gap-x-3 gap-y-0.5 px-3 py-2.5"
				data-small-model={what}
			>
				<span class="text-sm font-medium">{t(`small.${what}`)}</span>
				<span class="flex items-center gap-1 text-xs leading-5 tabular-nums">
					{#if what === 'likeness' && pictureServer.server}
						<span>{t('engine.where.server')}</span>
					{:else if kept.includes(what)}
						<Check class="size-3.5" aria-hidden="true" />
						<span>{t('engine.kept')}</span>
					{:else}
						<span class="sr-only">{t('engine.size')}: </span>
						<span>{megabytes(size, getLocale())}</span>
					{/if}
				</span>
				<p class="text-muted-foreground col-span-2 text-xs text-pretty">
					{t(`small.${what}.when`, { size: megabytes(PICTURE_WORDS_SIZE, getLocale()) })}
					<ModelPage name={t(`small.${what}`)} repo={repoOf(Object.values(files)[0])} {licences} />
				</p>
			</li>
		{/each}
	</ul>
	<p class="text-muted-foreground px-3 text-xs text-pretty">{t('small.about')}</p>
</section>
