<script lang="ts">
	// The colour of a kind of tag, beside its name. `maybe`: only a suggestion, as the text has it, with a broken line.
	import { tagColour } from './tags.svelte.ts';

	let { kind, maybe = false }: { kind: string; maybe?: boolean } = $props();
</script>

<span
	class={[
		'size-2.5 shrink-0 rounded-[2px] forced-color-adjust-none',
		maybe ? 'border border-dashed border-(--tag)' : 'bg-(--tag)',
	]}
	style:--tag={tagColour(kind)}
	aria-hidden="true"
></span>
