<script lang="ts">
	// The kinds that a region can be of, for a menu: each with its tile in the colour that the page draws it in.
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { classKey, isTable, KINDS } from '@ra-atr/document';
	import { KindMark } from '@ra-atr/page-viewer/light';
	import { kindName } from '#lib/block-names.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { LineGroup } from '#lib/types.ts';
	import { look } from './look.svelte.ts';

	let { group, onpick }: { group: LineGroup; onpick: (blockClass: string) => void } = $props();

	/** A region becomes a table by being read as one: only that gives its rows cells. */
	const kinds = $derived(
		KINDS.filter((blockClass) => isTable(group) || !isTable({ blockClass })).map((blockClass) => ({
			blockClass,
			kind: classKey(blockClass),
		})),
	);
</script>

<DropdownMenu.RadioGroup value={classKey(group.blockClass)} aria-label={t('block.kind')}>
	{#each kinds as { blockClass, kind } (kind)}
		<DropdownMenu.RadioItem value={kind} data-kind={kind} onSelect={() => onpick(blockClass)}
			><KindMark {kind} areas={look.markLook.areas} />{kindName(kind)}</DropdownMenu.RadioItem
		>
	{/each}
</DropdownMenu.RadioGroup>
