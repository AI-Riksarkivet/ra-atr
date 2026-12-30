<script lang="ts">
	// What a page names, on its card in the gallery: how many of each kind. Pointing at one says which. With a broken line
	// are those that are only suggested.
	import { t } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import type { Named } from './page-facts.svelte.ts';
	import TagMark from './TagMark.svelte';
	import { inTagOrder, tagName } from './tags.svelte.ts';

	let {
		tags,
		isHalf,
	}: {
		tags: ReadonlyMap<string, Named>;
		/** The page has half of its card: the other one of its scan has the rest. */
		isHalf: boolean;
	} = $props();

	/** So many names are told. */
	const TOLD = 8;

	function told(kind: string, { names, suggested }: Named): string {
		const each = [...new Set(names)];
		const rest = each.length - TOLD;
		const said = `${tagName(kind)}: ${each.slice(0, TOLD).join(', ')}${rest > 0 ? ` +${rest}` : ''}`;
		return suggested > 0 ? `${said}. ${t('tags.card.suggested', { n: suggested })}` : said;
	}
</script>

{#each inTagOrder(tags.keys()) as kind (kind)}
	{const named = $derived(tags.get(kind)!)}
	<span
		class="flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums"
		{...tip(told(kind, named))}
		data-card-tag={kind}
	>
		<TagMark {kind} maybe={named.suggested === named.names.length} />
		<span
			class={[
				'@max-[13rem]/scan:sr-only',
				isHalf && '@max-[27rem]/scan:sr-only',
				tags.size > 3 && (isHalf ? '@max-[52rem]/scan:sr-only' : '@max-[27rem]/scan:sr-only'),
			]}>{tagName(kind)}</span
		>
		{named.names.length}
	</span>
{/each}
