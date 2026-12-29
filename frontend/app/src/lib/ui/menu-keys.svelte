<script lang="ts">
	// The key that does the same as an entry of a menu, at its end. For the eye: the entry has it as `aria-keyshortcuts`.
	import { Kbd } from '@ui-kit/core/kbd';
	import { printed } from '@ra-atr/page-viewer/light';
	import type { Key } from '#lib/keys.ts';

	let { key }: { key: Key } = $props();
</script>

<span class="ml-auto flex gap-1 pl-6" aria-hidden="true">
	{#each printed(key)[0] as cap (cap)}<Kbd>{cap}</Kbd>{/each}
</span>
