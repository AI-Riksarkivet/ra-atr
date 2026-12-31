<script lang="ts">
	// Under which licence a model may be used, and the way to its page. It stands behind what is said of the model.
	import { ExternalLink } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { isCreditAsked, type Licence } from '#lib/model-config.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let { name, repo, licences }: { name: string; repo: string; licences: readonly Licence[] } =
		$props();
</script>

<a
	class="hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-0.5 rounded-xs whitespace-nowrap underline underline-offset-4 outline-none focus-visible:ring-2"
	href="https://huggingface.co/{repo}"
	target="_blank"
	rel="noreferrer"
	{...tip(t('engine.more.about'))}
	data-model-page
	>{t('engine.more')}<ExternalLink class="size-3" aria-hidden="true" /><span class="sr-only"
		>{` ${name}, ${t('opensNewTab')}`}</span
	></a
>
<span class="block" data-licence>
	{`${t('engine.licence')}: ${licences.join(', ')}. ${licences.some(isCreditAsked) ? t('engine.credit') : ''}`}
</span>
