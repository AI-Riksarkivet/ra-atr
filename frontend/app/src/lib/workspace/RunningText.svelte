<script lang="ts">
	// The page's text to read and to copy from: paragraphs, headings, and tables as tables.
	import { cn } from '@ui-kit/core/utils';
	import { isHeading } from '@ra-atr/document';
	import { blockName } from '#lib/block-names.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import EnlargeTable from './EnlargeTable.svelte';
	import LineText from './LineText.svelte';
	import type { TextView } from './text-view.svelte.ts';

	let { view }: { view: TextView } = $props();

	const lit = (line: number): boolean =>
		view.focus.hoveredLine === line || view.focus.chosenLine === line;
</script>

<div class="flex flex-col gap-3 px-4 py-2 text-sm leading-6" data-running-text>
	{#each view.blocks as { group, lines } (group.id)}
		{const heading = $derived(isHeading(group))}
		{const cells = $derived(view.tables.get(group.id)?.cells)}
		{const isChosen = $derived(view.focus.chosenGroup === group.id)}
		{#if cells !== undefined}
			<EnlargeTable {view} block={group.id} class="-mb-2 self-end" />
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (a wide table is moved sideways with the arrow keys) -->
			<div
				class={cn(
					'focus-visible:ring-ring overflow-x-auto outline-none focus-visible:ring-2',
					isChosen && 'bg-accent',
				)}
				role="region"
				aria-label={blockName(group)}
				tabindex="0"
				data-block={group.id}
				{@attach isChosen && bringIntoView}
			>
				<table class="border-collapse">
					<tbody>
						{#each lines as line (line.id)}
							<tr
								data-line={line.id}
								data-block={group.id}
								class={cn(lit(line.id) && 'bg-accent')}
								{@attach view.focus.chosenLine === line.id && bringIntoView}
							>
								<LineText {line} {view} {cells} />
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else if lines.length > 0}
			<!-- One line of the page under the other, as they stand on it. -->
			<div
				class={cn(
					'-mx-1.5 rounded-sm px-1.5 break-words whitespace-pre-wrap',
					heading && 'text-base font-medium',
					isChosen && 'bg-accent',
				)}
				role={heading ? 'heading' : undefined}
				aria-level={heading ? 3 : undefined}
				data-block={group.id}
				{@attach isChosen && bringIntoView}
			>
				{#each lines as line, i (line.id)}{i > 0 ? '\n' : ''}<span
						data-line={line.id}
						data-block={group.id}
						class={cn(lit(line.id) && 'bg-accent')}
						{@attach view.focus.chosenLine === line.id && bringIntoView}
					><LineText {line} {view} /></span>{/each}
			</div>
		{/if}
	{/each}
</div>
