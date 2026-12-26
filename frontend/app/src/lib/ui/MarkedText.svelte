<script lang="ts">
	// A text with what was found in it marked.
	import { piecesOf, type Range } from '@ra-atr/document';

	let { text, found: ranges }: { text: string; found: readonly Range[] } = $props();
</script>

{#each piecesOf({ text }, ranges) as { text: part, found }, i (i)}{#if found === undefined}{part}{:else}<mark
			class="text-foreground">{part}</mark
		>{/if}{/each}
