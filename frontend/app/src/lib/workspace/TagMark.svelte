<script lang="ts">
	// The colour of a kind of tag, beside its name.
	import { tagColour } from './tags.svelte.ts';

	let { kind }: { kind: string } = $props();
</script>

<span
	class="size-2.5 shrink-0 rounded-[2px] bg-(--tag) forced-color-adjust-none"
	style:--tag={tagColour(kind)}
	aria-hidden="true"
></span>
