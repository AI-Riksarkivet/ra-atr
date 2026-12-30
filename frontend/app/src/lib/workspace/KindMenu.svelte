<script lang="ts">
	// Which kinds of region are asked for: each with its tile in the colour that the page draws it in, and how many there
	// are of it.
	import { byKind } from '@ra-atr/document';
	import { KindMark } from '@ra-atr/page-viewer/light';
	import { kindName } from '#lib/block-names.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import ManyMenu from '#lib/ui/many-menu/ManyMenu.svelte';
	import { look } from './look.svelte.ts';

	let {
		label,
		found,
		asked = $bindable(),
		always = [],
		onpoint,
	}: {
		label: string;
		/** How many there are of each kind, by `classKey`. */
		found: ReadonlyMap<string, number>;
		/** Only these are asked for; none is named: every kind. */
		asked: readonly string[];
		/** These stand here also where there is none of them: else nobody knows that they can be asked for. */
		always?: readonly string[];
		/** One is pointed at, or none any more. */
		onpoint?: (kind: string | null) => void;
	} = $props();

	const choices = $derived(
		[...new Set([...always, ...found.keys(), ...asked])]
			.toSorted(byKind)
			.map((kind) => ({ value: kind, name: kindName(kind), count: found.get(kind) ?? 0 })),
	);
</script>

<ManyMenu {label} {choices} bind:chosen={asked} all={t('many.every')} {onpoint} data-many="kinds">
	{#snippet mark(kind)}<KindMark {kind} areas={look.markLook.areas} />{/snippet}
</ManyMenu>
