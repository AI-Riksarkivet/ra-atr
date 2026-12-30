<script lang="ts">
	// The sign of a button that stops what runs: the square, and around it a ring that turns for as long as it does.
	let { isRunning = true, ...rest }: { isRunning?: boolean; 'data-icon'?: string } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2.5"
	aria-hidden="true"
	{...rest}
>
	<rect x="8" y="8" width="8" height="8" fill="currentColor" stroke="none" />
	<circle cx="12" cy="12" r="10" opacity="0.22" />
	{#if isRunning}
		<path
			d="M22 12A10 10 0 0 0 12 2"
			class="origin-center animate-[spin_850ms_linear_infinite] motion-reduce:[animation-duration:2s]"
		/>
	{/if}
</svg>
