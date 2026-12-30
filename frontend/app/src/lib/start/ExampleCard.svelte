<script lang="ts">
	// A page that comes with the app, for whoever has nothing of their own open yet: what it is, and the way to it.
	import { resolve } from '$app/paths';
	import { cardVariants } from '@ui-kit/core/card';
	import { pagePath } from '#lib/addresses.ts';
	import { COMES_CLOSER } from './comes-closer.ts';
	import { getLocale } from '#lib/i18n.svelte.ts';
	import { EXAMPLES_ID, exampleThumbUrl, type Example } from '#lib/library/examples.ts';

	let { example, number }: { example: Example; /** Of its page. */ number: number } = $props();
</script>

<a
	href={resolve(pagePath({ volumeId: EXAMPLES_ID, id: `${EXAMPLES_ID}/${number}` }))}
	class={cardVariants({ interactive: true, class: 'group/card flex h-full flex-col' })}
	data-example={example.name}
>
	<span class="block h-40 overflow-hidden">
		<img
			src={exampleThumbUrl(number)}
			alt=""
			draggable="false"
			decoding="async"
			class={['bg-muted size-full object-cover object-[50%_12%]', COMES_CLOSER]}
		/>
	</span>
	<span class="flex flex-col gap-1 px-3 pt-2.5 pb-3">
		<span class="text-base leading-snug font-medium text-balance">{example.title[getLocale()]}</span
		>
		<span class="text-muted-foreground text-xs text-pretty">{example.about[getLocale()]}</span>
	</span>
</a>
