<script lang="ts">
	// Tools that belong together, in one box of the toolbar.
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '@ui-kit/core/utils';

	let {
		label,
		class: className,
		children,
		...rest
	}: HTMLAttributes<HTMLDivElement> & {
		/** What they are for, where what stands in the box does not say it. */
		label?: string;
	} = $props();
</script>

<div
	{...rest}
	data-tool-group
	role={label ? 'group' : undefined}
	aria-label={label}
	class={cn(
		'border-border bg-card flex h-8 shrink-0 items-center gap-0.5 rounded-md border p-px',
		className,
	)}
>
	{@render children?.()}
</div>
