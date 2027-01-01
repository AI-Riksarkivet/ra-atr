<script lang="ts">
	// A page that comes with the app, for whoever has nothing of their own open yet: what it is, and the way to it. It is small:
	// what one came for is above, and all of it is to be in view at once.
	import { resolve } from '$app/paths';
	import { cardVariants } from '@ui-kit/core/card';
	import { pagePath } from '#lib/addresses.ts';
	import { COMES_CLOSER } from './comes-closer.ts';
	import { getLocale } from '#lib/i18n.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { EXAMPLES_ID, exampleThumbUrl, type Example } from '#lib/library/examples.ts';

	let { example, number }: { example: Example; /** Of its page. */ number: number } = $props();
</script>

<a
	href={resolve(pagePath({ volumeId: EXAMPLES_ID, id: `${EXAMPLES_ID}/${number}` }))}
	class={cardVariants({ interactive: true, class: 'group/card flex h-full flex-col' })}
	data-example={example.name}
	{...tip(example.about[getLocale()])}
>
	<span class="block h-24 overflow-hidden">
		<img
			src={exampleThumbUrl(number)}
			alt=""
			draggable="false"
			decoding="async"
			class={['bg-muted size-full object-cover object-[50%_12%]', COMES_CLOSER]}
		/>
	</span>
	<span class="flex flex-col gap-0.5 px-2.5 pt-1.5 pb-2">
		<span class="truncate text-sm font-medium">{example.title[getLocale()]}</span>
		<span class="text-muted-foreground line-clamp-2 text-xs">{example.about[getLocale()]}</span>
	</span>
</a>
