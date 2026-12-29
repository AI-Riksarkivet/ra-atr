<script lang="ts">
	// What can be done with the box that is chosen on the page: say what it is, read what is in it again, or take it away.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ChevronDown, ScanText, Table, Trash2 } from '@lucide/svelte';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import KindItems from './KindItems.svelte';
	import { canBeTable, readBlock, readLine } from './read.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		target,
		onfollow,
		onread,
		onremove,
	}: {
		view: TextView;
		target: PageTarget;
		/** Bring what was changed into view on the page. */
		onfollow: (to: PageTarget | null) => void;
		/** It is being read: these buttons go away until it is. */
		onread: () => void;
		onremove: () => void;
	} = $props();

	const page = $derived(view.page);
	const group = $derived(page.groups.find(({ id }) => id === target.group));
	const line = $derived(page.lines.find(({ id }) => id === target.line));
	/** Its text is that of another box: the person may want to know what is in this one. */
	const isBehind = $derived((line ?? group)?.reshaped);
	const again = $derived(t(line ? 'line.again' : 'block.again'));

	async function read(asTable?: boolean): Promise<void> {
		if (line) await readLine(page, line);
		else if (group) await readBlock(page, group, asTable);
		if (reading.isAsked(page)) onread();
	}
</script>

<!-- Right after its name, which this changes. -->
{#if !line && group && view.canArrange}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-xs"
					class="-ml-1"
					aria-label={t('block.kind')}
					data-action="kind"><ChevronDown /></Button
				>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start">
			<KindItems {group} onpick={(blockClass) => onfollow(view.setKind(group, blockClass))} />
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
{#if line || group?.rect}
	<Button
		variant={isBehind ? 'default' : 'ghost'}
		size={isBehind ? 'xs' : 'icon-xs'}
		{...isBehind ? tip(again) : { 'aria-label': again }}
		onclick={() => read()}
		data-action="read-box"><ScanText />{isBehind ? t('read.again') : ''}</Button
	>
{/if}
{#if !line && group && canBeTable(group)}
	<Button
		variant="ghost"
		size="icon-xs"
		aria-label={t('block.asTable')}
		onclick={() => read(true)}
		data-action="read-table"><Table /></Button
	>
{/if}
<Button
	variant="ghost"
	size="icon-xs"
	aria-label={t(line ? 'line.remove' : 'block.remove')}
	aria-keyshortcuts={keyOf(PAGE_KEYS.remove)}
	onclick={onremove}
	data-action="remove-box"><Trash2 /></Button
>
