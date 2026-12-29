<script lang="ts">
	// Undo and Redo of what was changed on several pages of a volume at once.
	import { Redo2, Undo2 } from '@lucide/svelte';
	import { Button } from '@ui-kit/core/button';
	import { t } from '#lib/i18n.svelte.ts';
	import { GALLERY_KEYS, keyOf } from '#lib/keys.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let {
		canUndo,
		canRedo,
		onturn,
	}: { canUndo: boolean; canRedo: boolean; onturn: (how: 'undo' | 'redo') => void } = $props();

	const buttons = $derived([
		{ how: 'undo', Icon: Undo2, can: canUndo },
		{ how: 'redo', Icon: Redo2, can: canRedo },
	] as const);
</script>

{#if canUndo || canRedo}
	<div class="flex">
		{#each buttons as { how, Icon, can } (how)}
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={t(how)}
				aria-keyshortcuts={keyOf(GALLERY_KEYS[how])}
				aria-disabled={!can}
				{...tip(t(`replace.${how}.about`))}
				onclick={() => can && onturn(how)}
				data-action={how}><Icon /></Button
			>
		{/each}
	</div>
{/if}
