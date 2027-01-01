<script lang="ts" module>
	/** What a screen reader says of the row: what is seen of it. */
	export function nameOfBlock({
		group,
		number,
		lines,
		all,
		certainty,
		isSeen,
	}: ShownBlock): string {
		const said = [`${number} ${blockName(group)}`, partOf('lines', lines.length, all)];
		if (isSeen) said.push(t('is.checked'));
		else if (certainty !== null) said.push(t('block.confidence', { n: Math.round(certainty) }));
		return said.join(', ');
	}
</script>

<script lang="ts">
	// A block in the text beside the page: its place in the reading, what it is, and what can be done with it.
	import { Button } from '@ui-kit/core/button';
	import { ClassMark } from '@ui-kit/core/class-mark';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { Input } from '@ui-kit/core/input';
	import { cn } from '@ui-kit/core/utils';
	import { ChevronRight, EllipsisVertical, Pencil, Table2 } from '@lucide/svelte';
	import { classKey } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { partOf } from '#lib/amounts.ts';
	import { blockName, foundWith } from '#lib/block-names.ts';
	import { copy } from '#lib/clipboard.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS, type Key } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { cutOut } from '#lib/library/pictures.ts';
	import MenuKeys from '#lib/ui/menu-keys.svelte';
	import Submenu from '#lib/ui/submenu.svelte';
	import { tip } from '#lib/ui/tips/index.ts';
	import EnlargeTable from './EnlargeTable.svelte';
	import KindItems from './KindItems.svelte';
	import KindSuggestion from './KindSuggestion.svelte';
	import { look } from './look.svelte.ts';
	import { pictureSuggestions as suggestions } from './picture-suggestions.svelte.ts';
	import { canBeTable, mayBeTable, readBlock } from './read.ts';
	import type { ShownBlock, TextView } from './text-view.svelte.ts';
	import { pictureOn } from './volume-pictures.ts';

	let {
		view,
		block,
		expanded,
		selected,
		active,
		ontoggle,
		onfollow,
		onshow,
		onwrite,
		onreshape,
		onremove,
		onacted,
	}: {
		view: TextView;
		block: ShownBlock;
		expanded: boolean;
		selected: boolean;
		/** Its controls can be tabbed to. */
		active: boolean;
		ontoggle: () => void;
		/** Bring what was changed into view on the page. */
		onfollow: (to: PageTarget | null) => void;
		/** Show the block whole on the page. */
		onshow: () => void;
		/** Write a line as its last one; null while that cannot be done. */
		onwrite: (() => void) | null;
		/** Have its box moved and resized there; null while that cannot be done. */
		onreshape: (() => void) | null;
		onremove: () => void;
		/** The field for its name is closed. */
		onacted: () => void;
	} = $props();

	const { group, number, lines, all, certainty, isSeen } = $derived(block);
	const page = $derived(view.page);
	const hovered = $derived(view.focus.hoveredGroup === group.id);
	const name = $derived(blockName(group));
	const sure = $derived(foundWith(group));
	const counted = $derived(partOf('lines', lines.length, all));
	const isLikeTable = $derived(mayBeTable(page, group));
	const shownPicture = $derived(pictureOn(page, group));
	const suggested = $derived(shownPicture && view.canArrange ? suggestions.of(shownPicture) : null);
	const tabindex = $derived(active ? 0 : -1);

	let renaming = $state(false);
	let draft = $state('');
	/** What was chosen in the menu takes the keyboard along. */
	let isAway = false;

	const text = (): string => {
		const byId = new Map(page.lines.map((line) => [line.id, line.text]));
		return group.lineIds.map((id) => byId.get(id) ?? '').join('\n');
	};

	/** The block's part of the page's picture. */
	async function picture(): Promise<Blob> {
		const whole = await library.picture(page);
		if (!whole || !group.rect) throw new Error('No picture.');
		return cutOut(whole, group.rect);
	}

	/** What is moved is chosen: the keys that do the same go on with it. */
	function move(by: 1 | -1): void {
		view.choose({ group: group.id, line: null });
		onfollow(view.moveChosen(by));
	}

	function rename(): void {
		if (renaming) edits.rename(page, group, draft);
		renaming = false;
		onacted();
	}
</script>

{#snippet place(label: 'block.earlier' | 'block.later', by: 1 | -1, key: Key, isLast: boolean)}
	<DropdownMenu.Item disabled={isLast} aria-keyshortcuts={keyOf(key)} onSelect={() => move(by)}
		>{t(label)}<MenuKeys {key} /></DropdownMenu.Item
	>
{/snippet}

<div
	class={cn('flex h-9 items-center gap-2 px-1', hovered && !selected && 'bg-accent/50')}
	data-block={group.id}
>
	<Button
		variant="ghost"
		size="icon-xs"
		tabindex={-1}
		aria-label={t(expanded ? 'block.collapse' : 'block.expand', { name })}
		data-block-fold
		onclick={ontoggle}
		><ChevronRight
			class={cn('transition-transform duration-(--duration-fast)', expanded && 'rotate-90')}
		/></Button
	>
	{#if renaming}
		<form
			class="min-w-0 flex-1"
			onsubmit={(e) => {
				e.preventDefault();
				rename();
			}}
		>
			<Input
				bind:value={draft}
				class="h-7 text-sm"
				aria-label={t('block.rename')}
				onblur={rename}
				onkeydown={(e: KeyboardEvent) => {
					if (e.key !== 'Escape') return;
					e.stopPropagation();
					renaming = false;
					onacted();
				}}
				{@attach (element) => (element as HTMLInputElement).select()}
			/>
		</form>
	{:else}
		<ClassMark colour={look.colourOf(classKey(group.blockClass))} {number} />
		<span class="min-w-0 truncate text-sm">{name}</span>
		{#if view.tables.has(group.id)}
			<EnlargeTable
				{view}
				block={group.id}
				beside
				{tabindex}
				key={selected ? keyOf(PAGE_KEYS.largeTable) : undefined}
			/>
		{:else if isLikeTable}
			<Button
				variant="secondary"
				size="xs"
				{tabindex}
				{...tip(t('block.likeTable'))}
				data-action="read-as-table"
				onclick={() => readBlock(page, group, true)}
				><Table2 /><span class="@max-md/text:sr-only">{t('block.asTable')}</span></Button
			>
		{/if}
		{#if suggested && shownPicture}
			<KindSuggestion
				kind={suggested}
				{tabindex}
				class="ml-auto"
				onanswer={(isRight) =>
					isRight ? onfollow(view.setKind(group, suggested)) : suggestions.refuse(shownPicture)}
			/>
		{/if}
		{#if shownPicture && all === 0}
			<!-- No lines are missing in a picture. -->
			{#if !suggested}<span class="ml-auto"></span>{/if}
		{:else}
			<!-- The last of it says what the figures of the lines below are, and ends where they do. The count is a new element
		     each time: WebKit goes on showing the former words of one that stays, when a search moves the row at once. -->
			<span class="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums"
				>{#key counted}<span>{counted}</span>{/key}{#if isSeen}<span
						data-block-seen
						{...tip(t('block.checked'))}>{` · ${t('is.checked')}`}</span
					>{:else if certainty !== null}<span data-block-certainty {...tip(t('block.certainty'))}
						>{` · ${t('block.confidence', { n: Math.round(certainty) })}`}</span
					>{/if}</span
			>
			{#if all === 0 && onwrite}
				<Button size="xs" variant="secondary" {tabindex} onclick={onwrite} data-action="write-line"
					><Pencil />{t('line.write')}</Button
				>
			{/if}
		{/if}
	{/if}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-xs"
					{tabindex}
					aria-label={t('block.menu', { name: `${number} ${name}` })}><EllipsisVertical /></Button
				>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			align="end"
			class="min-w-48"
			onCloseAutoFocus={(e: Event) => {
				// The name's own field has the focus then, or the box on the page.
				if (renaming || isAway) e.preventDefault();
				isAway = false;
			}}
		>
			{#if sure !== null}
				<DropdownMenu.Label>{t('block.sure', { n: sure })}</DropdownMenu.Label>
				<DropdownMenu.Separator />
			{/if}
			<DropdownMenu.Item onSelect={onshow}>{t('block.show')}</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => copy({ text: text() })}
				>{t('block.copy')}</DropdownMenu.Item
			>
			{#if group.rect}
				<DropdownMenu.Item onSelect={() => copy({ text: text(), picture: picture() })}
					>{t('block.copyBoth')}</DropdownMenu.Item
				>
			{/if}
			<DropdownMenu.Separator />
			{#if view.canArrange}
				<Submenu label={t('block.kind')}>
					<KindItems {group} onpick={(blockClass) => onfollow(view.setKind(group, blockClass))} />
				</Submenu>
			{/if}
			<DropdownMenu.Item
				onSelect={() => {
					draft = name;
					renaming = true;
				}}>{t('block.rename')}</DropdownMenu.Item
			>
			{#if view.canArrange}
				{@render place('block.earlier', -1, PAGE_KEYS.earlier, number === 1)}
				{@render place('block.later', 1, PAGE_KEYS.later, number === page.groups.length)}
				{#if view.canJoinRegion(group)}
					<DropdownMenu.Item onSelect={() => onfollow(view.joinRegion(group))}
						>{t('block.join')}</DropdownMenu.Item
					>
				{/if}
				<!-- Of two, one of the above does it. -->
				{#if page.groups.length > 2}
					<DropdownMenu.Item
						onSelect={() => {
							look.tool = 'hand';
							view.ordering.start();
						}}>{t('order.start')}</DropdownMenu.Item
					>
				{/if}
			{/if}
			{#if onwrite}
				<DropdownMenu.Item
					onSelect={() => {
						isAway = true;
						onwrite();
					}}>{t('line.write')}</DropdownMenu.Item
				>
			{/if}
			<DropdownMenu.Separator />
			{#if group.rect}
				<DropdownMenu.Item onSelect={() => readBlock(page, group)}
					>{t('block.again')}</DropdownMenu.Item
				>
				{#if canBeTable(group)}
					<DropdownMenu.Item onSelect={() => readBlock(page, group, true)}
						>{t('block.asTable')}</DropdownMenu.Item
					>
				{/if}
				{#if onreshape}
					<DropdownMenu.Item
						onSelect={() => {
							isAway = true;
							onreshape();
						}}>{t('block.reshape')}</DropdownMenu.Item
					>
				{/if}
				<DropdownMenu.Separator />
			{/if}
			<DropdownMenu.Item onSelect={onremove}>{t('remove')}</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
