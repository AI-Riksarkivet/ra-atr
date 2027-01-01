<script lang="ts">
	// In the tool bar, after the tools: what a press or a drag on the page does now, and what can be chosen about that. It
	// does not lie over the page, where it would hide what is written at its top.
	import type { Snippet } from 'svelte';

	let { said, children }: { said: string; children: Snippet } = $props();
</script>

<div
	class="border-border flex min-w-0 items-center gap-2 border-l pl-3 text-xs whitespace-nowrap"
	data-stage-bar
>
	<p class="@max-5xl/tools:sr-only">{said}</p>
	{@render children()}
</div>
