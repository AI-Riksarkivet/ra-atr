<script lang="ts">
	// Which of an opening's two pages it is, where the other does not stand beside it: an open book with that side filled.
	import { cn } from '@ui-kit/core/utils';

	let { side, class: className }: { side: 'left' | 'right'; class?: string } = $props();
</script>

<svg
	viewBox="0 0 20 14"
	class={cn('h-3 w-[1.1rem]', className)}
	aria-hidden="true"
	data-side={side}
>
	<path
		d="M2 1h7v12H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Zm9 0h7a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-7Z"
		class="fill-none stroke-current opacity-60"
		stroke-width="1.5"
	/>
	<rect x={side === 'left' ? 1 : 11} y="1" width="8" height="12" rx="1" fill="currentColor" />
</svg>
