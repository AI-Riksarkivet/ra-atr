<script lang="ts">
	// Over the page, at its top: what a press or a drag on it does now, and what can be chosen about that.
	import type { Snippet } from 'svelte';

	let { said, children }: { said: string; children: Snippet } = $props();
</script>

<div
	class="border-border bg-card/95 text-card-foreground absolute top-3 left-1/2 z-20 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-md border py-1 pr-1 pl-3 text-xs shadow-sm backdrop-blur"
	data-stage-bar
>
	<p>{said}</p>
	{@render children()}
</div>
