<script lang="ts">
	// Adapted from Baby UI's `download-card` (its step track; https://github.com/kanakkholwal/baby-ui, Apache-2.0; see
	// THIRD_PARTY.md). The steps of one long job in a row: done, the one that runs, and those to come.
	import { cn } from '@ui-kit/core/utils';
	import { Check } from '@lucide/svelte';

	let {
		steps,
		current,
		label,
		class: className,
	}: {
		steps: readonly { id: string; label: string }[];
		/** The id of the step that runs; one that is not in the list leaves all to come. */
		current: string | null;
		/** What the steps are of. */
		label: string;
		class?: string;
	} = $props();

	const at = $derived(steps.findIndex(({ id }) => id === current));
</script>

<ol
	data-slot="step-track"
	aria-label={label}
	class={cn('@container flex min-w-0 items-center gap-2 text-xs', className)}
>
	{#each steps as step, i (step.id)}
		{const state = $derived(i < at ? 'done' : i === at ? 'current' : 'upcoming')}
		<li class="flex min-w-0 items-center gap-2 not-first:flex-1" data-state={state}>
			{#if i > 0}
				<span aria-hidden="true" class="bg-border relative h-px min-w-3 flex-1">
					<span
						class={cn(
							'bg-primary absolute inset-0 origin-left transition-transform duration-(--duration-slow) ease-(--ease-ui-out)',
							state === 'upcoming' && 'scale-x-0',
						)}
					></span>
				</span>
			{/if}
			<span
				aria-current={state === 'current' ? 'step' : undefined}
				class={cn(
					'flex min-w-0 items-center gap-1.5',
					state === 'current' ? 'text-foreground' : 'text-muted-foreground',
				)}
			>
				{#if state === 'done'}
					<Check class="text-primary size-3 shrink-0" aria-hidden="true" />
				{:else}
					<span
						aria-hidden="true"
						class={cn(
							'size-1.5 shrink-0',
							state === 'current'
								? 'bg-primary motion-safe:animate-pulse'
								: 'bg-muted-foreground/50',
						)}
					></span>
				{/if}
				<!-- Where it is narrow only the step that runs keeps its words. -->
				<span class={state === 'current' ? 'truncate' : '@max-md:sr-only'}>{step.label}</span>
			</span>
		</li>
	{/each}
</ol>
