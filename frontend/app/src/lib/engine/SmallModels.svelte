<script lang="ts">
	// The models that the app has besides the one that reads: there is nothing to choose, but a person can see that they
	// are there, what each is for, when it is loaded, and whether it has been downloaded.
	import { onMount } from 'svelte';
	import { MEANING_FILES, MEANING_SIZE, TAGGER_FILES, TAGGER_SIZE } from '@ra-atr/reading';
	import { Check, ExternalLink } from '@lucide/svelte';
	import { megabytes } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { howMuchIsKept } from '#lib/model-cache.ts';

	const id = $props.id();
	const MODELS = [
		{ what: 'tags', files: TAGGER_FILES, size: TAGGER_SIZE },
		{ what: 'meaning', files: MEANING_FILES, size: MEANING_SIZE },
	] as const;

	/** Whose files these are on Hugging Face, from a file's address. */
	const repoOf = (url: string): string => new URL(url).pathname.split('/resolve/')[0]!.slice(1);

	let kept = $state.raw<readonly string[]>([]);
	onMount(async () => {
		const amounts = await Promise.all(
			MODELS.map(({ files }) => howMuchIsKept(Object.values(files)).catch(() => 'none')),
		);
		kept = MODELS.flatMap(({ what }, i) => (amounts[i] === 'all' ? [what] : []));
	});
</script>

<section class="flex flex-col gap-1.5" aria-labelledby={id} data-small-models>
	<h3 {id} class="px-3 text-sm font-medium">{t('small')}</h3>
	<ul class="divide-border border-border flex flex-col divide-y rounded-lg border">
		{#each MODELS as { what, files, size } (what)}
			<li
				class="grid grid-cols-[minmax(0,1fr)_8rem] gap-x-3 gap-y-0.5 px-3 py-2.5"
				data-small-model={what}
			>
				<span class="text-sm font-medium">{t(`small.${what}`)}</span>
				<span class="flex items-center gap-1 text-xs leading-5 tabular-nums">
					{#if kept.includes(what)}<Check class="size-3.5" aria-hidden="true" />{t('engine.kept')}
					{:else}<span class="sr-only">{t('engine.size')}: </span>{megabytes(size, getLocale())}{/if}
				</span>
				<p class="text-muted-foreground col-span-2 text-xs text-pretty">
					{t(`small.${what}.when`)}
					<a
						class="hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-0.5 rounded-xs whitespace-nowrap underline underline-offset-4 outline-none focus-visible:ring-2"
						href="https://huggingface.co/{repoOf(files.model)}"
						target="_blank"
						rel="noreferrer"
						>{t('engine.more')}<ExternalLink class="size-3" aria-hidden="true" /><span
							class="sr-only">{` ${t(`small.${what}`)}, ${t('opensNewTab')}`}</span
						></a
					>
				</p>
			</li>
		{/each}
	</ul>
	<p class="text-muted-foreground px-3 text-xs text-pretty">{t('small.about')}</p>
</section>
