<script lang="ts">
	// That something of the volume is not kept, or not yet. While all of it is, there is nothing to say here: the volume's
	// menu has where it is kept.
	import { Button } from '@ui-kit/core/button';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { keptInWords } from './kept-in-words.ts';
	import { tellLost } from './lost-files.ts';

	let { volume }: { volume: Volume } = $props();

	const { tone, words, why, lost } = $derived(keptInWords(volume));
</script>

<span
	class="text-muted-foreground flex items-center gap-1.5 px-2 text-xs whitespace-nowrap empty:hidden"
	role="status"
	{...tip(why)}
	>{#if lost}<Button
			variant="secondary"
			size="xs"
			onclick={() => tellLost(volume)}
			data-action="lost-files"><StatusMark {tone} size="sm" />{words}</Button
		>{:else if tone !== 'success'}<StatusMark {tone} size="sm" />{words}{/if}</span
>
