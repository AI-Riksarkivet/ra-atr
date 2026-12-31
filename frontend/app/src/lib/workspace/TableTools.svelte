<script lang="ts">
	// What a person can do with the chosen cell of the large table, and with its row and its column. A press with the right
	// button on a cell opens the same menu there.
	import { Button } from '@ui-kit/core/button';
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { ArrowLeftToLine, ArrowRightFromLine, Check, ChevronDown, Table2 } from '@lucide/svelte';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { t, type TranslationKey } from '#lib/i18n.svelte.ts';
	import { keyOf, TABLE_KEYS, type Key } from '#lib/keys.ts';
	import MenuKeys from '#lib/ui/menu-keys.svelte';
	import { tip } from '#lib/ui/tips/index.ts';
	import { amountOf } from '#lib/amounts.ts';
	import { tellChange } from './change-notice.svelte.ts';
	import type { TableChange } from './table-changes.ts';
	import type { TextView } from './text-view.svelte.ts';
	import ToolButton from './ToolButton.svelte';
	import ToolGroup from './ToolGroup.svelte';

	let {
		view,
		onfollow,
		onacted,
	}: {
		view: TextView;
		/** Bring what is chosen then into view on the page. */
		onfollow: (to: PageTarget | null) => void;
		/** Something was done from the menu: the table has the keyboard again. */
		onacted: () => void;
	} = $props();

	/** The chosen row and column, as they are numbered. */
	const [row, column] = $derived([
		(view.cells.spot?.row ?? 0) + 1,
		(view.cells.spot?.cell ?? 0) + 1,
	]);

	let open = $state(false);
	/** What the menu stands beside; null for its own button. */
	let beside = $state.raw<DOMRect | null>(null);
	let menu = $state<HTMLElement | null>(null);
	let hasActed = false;

	export function openAt(place: DOMRect): void {
		beside = place;
		open = true;
		// It was open elsewhere, and the press took the keyboard from it.
		menu?.focus({ preventScroll: true });
	}

	const NAMES = {
		moveRight: 'table.move.right',
		moveLeft: 'table.move.left',
		removeCell: 'table.cell.remove',
		cutRow: 'table.row.cut',
		splitRow: 'table.row.split',
		joinRow: 'table.row.join',
		rowAbove: 'table.row.above',
		rowBelow: 'table.row.below',
		removeRow: 'table.row.remove',
		columnBefore: 'table.column.before',
		columnAfter: 'table.column.after',
		removeColumn: 'table.column.remove',
		removeEmptyColumns: 'table.columns.empty',
	} as const satisfies Record<TableChange, TranslationKey>;

	/** What has taken text away from a part of the table that may not be in view. */
	const removed = $derived<Partial<Record<TableChange, string>>>({
		cutRow: t('table.row.wasCut', { n: row }),
		removeRow: t('table.row.removed', { n: row }),
		removeColumn: t('table.column.removed', { n: column }),
		removeEmptyColumns: amountOf('table.columns.cleared', view.cells.emptyColumns),
	});

	function make(change: TableChange): void {
		const what = removed[change];
		const to = view.cells.changeTable(change);
		if (!to) return;
		if (what) tellChange(view.page, what);
		onfollow(to);
	}
	const checkRow = (): void => onfollow(view.cells.checkRow());
</script>

{#snippet item(
	name: TranslationKey,
	act: () => void,
	{ key, isOff }: { key?: Key; isOff: boolean },
)}
	<DropdownMenu.Item
		disabled={isOff}
		aria-keyshortcuts={key && keyOf(key)}
		data-change={name}
		onSelect={() => {
			hasActed = true;
			act();
		}}
	>
		{t(name)}
		{#if key}<MenuKeys {key} />{/if}
	</DropdownMenu.Item>
{/snippet}

{#snippet change(what: TableChange, key?: Key)}
	{@render item(NAMES[what], () => make(what), { key, isOff: !view.cells.canChangeTable(what) })}
{/snippet}

<ToolGroup>
	<ToolButton
		label={t('table.row.right')}
		about={t('table.row.right.about')}
		icon={Check}
		key={TABLE_KEYS.checkRow}
		onclick={checkRow}
		data-action="check-row"
	/>
	<ToolButton
		label={t('table.move.left')}
		about={t('table.move.left.about')}
		icon={ArrowLeftToLine}
		key={TABLE_KEYS.moveLeft}
		isOff={!view.cells.canChangeTable('moveLeft')}
		onclick={() => make('moveLeft')}
		data-action="move-left"
	/>
	<ToolButton
		label={t('table.move.right')}
		about={t('table.move.right.about')}
		icon={ArrowRightFromLine}
		key={TABLE_KEYS.moveRight}
		isOff={!view.cells.canChangeTable('moveRight')}
		onclick={() => make('moveRight')}
		data-action="move-right"
	/>
	<DropdownMenu.Root
		bind:open={
			() => open,
			(next) => {
				// Its button was pressed: `openAt` does not come by here.
				if (next) beside = null;
				open = next;
			}
		}
	>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="sm"
					aria-label={t('table.change')}
					{...tip(t('table.change.about'))}
					data-table-menu
				>
					<Table2 data-icon="inline-start" /><span class="max-[1280px]:hidden"
						>{t('table.change')}</span
					><ChevronDown data-icon="inline-end" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			bind:ref={menu}
			class="min-w-72"
			align="start"
			customAnchor={beside && { getBoundingClientRect: () => beside! }}
			alignOffset={beside ? 2 : 0}
			sideOffset={beside ? 2 : 6}
			preventScroll={false}
			onCloseAutoFocus={(e: Event) => {
				// Its button gets the keyboard only where nothing came of a press on it.
				if (beside || hasActed) {
					e.preventDefault();
					onacted();
				}
				hasActed = false;
			}}
		>
			{@render change('moveRight', TABLE_KEYS.moveRight)}
			{@render change('moveLeft', TABLE_KEYS.moveLeft)}
			{@render change('removeCell')}
			{@render change('cutRow')}
			<DropdownMenu.Separator />
			<DropdownMenu.Label>{t('table.row', { n: row })}</DropdownMenu.Label>
			{@render item('table.row.right', checkRow, { key: TABLE_KEYS.checkRow, isOff: false })}
			{@render change('rowAbove')}
			{@render change('rowBelow')}
			{@render change('splitRow')}
			{@render change('joinRow')}
			{@render change('removeRow')}
			<DropdownMenu.Separator />
			<DropdownMenu.Label>{t('table.column', { n: column })}</DropdownMenu.Label>
			{@render change('columnBefore')}
			{@render change('columnAfter')}
			{@render change('removeColumn')}
			{@render change('removeEmptyColumns')}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</ToolGroup>
