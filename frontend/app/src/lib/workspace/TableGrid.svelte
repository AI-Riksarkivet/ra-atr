<script lang="ts">
	// All rows of a table, to be gone through and written in cell by cell, as in a spreadsheet. What tells where one is
	// stays in place while the rest moves under it: the numbers of the rows and columns, and the table's first row and
	// first column, where there is room beside them.
	import { flushSync, onMount, untrack } from 'svelte';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { TriangleAlert } from '@lucide/svelte';
	import { targetOf, type PageTarget } from '@ra-atr/page-viewer';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyIn, TABLE_KEYS, takesKeys } from '#lib/keys.ts';
	import type { Line } from '#lib/types.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import CellField from './CellField.svelte';
	import { cellsAsHtml, cellsAsText, copiedCells } from './copied-cells.ts';
	import { oddInWords } from './fit-in-words.ts';
	import { correctedInWords } from './line-in-words.ts';
	import LineText from './LineText.svelte';
	import { emptyCells, pasteCells } from './paste-cells.ts';
	import { cellTexts } from './pieces.ts';
	import { holds } from './table-area.ts';
	import { stepIn, type Spot, type Way } from './table-steps.ts';
	import { stateOf } from './text-filter.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		block,
		label,
		onfollow,
		onmenu,
		onfind,
	}: {
		view: TextView;
		/** The block whose lines are the rows. */
		block: string;
		label: string;
		/** Bring what was chosen into view on the page. */
		onfollow: (to: PageTarget | null) => void;
		/** Show what can be done with the chosen cell, there. */
		onmenu: (place: DOMRect) => void;
		/** Go to the field that searches the table. */
		onfind: () => void;
	} = $props();

	const id = $props.id();
	const rows = $derived(view.rowsOf(block));
	const cells = $derived(view.tables.get(block)?.cells ?? 0);
	const chosen = $derived.by((): Spot | null => {
		const { chosenCell } = view.focus;
		const row = rows.findIndex(({ id }) => id === chosenCell?.line);
		return row < 0 ? null : { row, cell: chosenCell!.cell };
	});

	/** All that are chosen, where they are several. */
	const area = $derived(view.cells.area);
	const [left, right] = $derived([area?.left ?? 0, area?.right ?? -1]);

	/** The cell that is being written in, and the text that it is in: by its end the page may be another one. */
	interface Writing {
		of: TextView;
		line: number;
		cell: number;
		isNew: boolean;
	}
	let writing = $state.raw<Writing | null>(null);

	let grid: HTMLTableElement;
	let list: HTMLElement;
	let [across, down] = $state([0, 0]);
	/** The sizes of what stays in place: the numbers of the columns and of the rows, the first row, the first column. */
	let [band, numbers, firstRow, firstColumn] = $state([0, 0, 0, 0]);
	/** Of the room, so much at most for a row or a column that stays: with more it would hide what it is there for. */
	const MOST = 0.4;
	const holdsRow = $derived(band + firstRow < MOST * down);
	const holdsColumn = $derived(numbers + firstColumn < MOST * across);

	const idOf = (line: number, cell: number): string => `${id}-${line}-${cell}`;

	function choose({ row, cell }: Spot): void {
		const line = rows[row].id;
		view.cells.unpick();
		onfollow(view.choose({ group: block, line, cell: { line, cell } }));
	}

	/** Go to the cell on that way; false where the table ends. */
	function go(way: Way, by?: number): boolean {
		const from = chosen;
		const to = stepIn({ rows: rows.length, cells }, from, way, by);
		if (!to) return false;
		choose(to);
		toEdge(from, to);
		return true;
	}

	/** A first row or column that stays in place is in view from everywhere, and what is beside it is not. */
	function toEdge(from: Spot | null, to: Spot): void {
		if (to.row === 0 && from?.row !== 0) list.scrollTop = 0;
		if (to.cell === 0 && from?.cell !== 0) list.scrollLeft = 0;
	}

	/** Choose all up to that cell too, and have it in view: the chosen one stays the one that is written in. */
	function chooseTo(to: Spot): void {
		const from = view.cells.corner;
		if (to.row === from?.row && to.cell === from.cell) return;
		view.cells.pickTo(to);
		const cell = elementAt(to);
		if (cell) comeIntoView(cell);
		toEdge(from, to);
	}

	function goTo(way: Way, by?: number): void {
		const to = stepIn({ rows: rows.length, cells }, view.cells.corner, way, by);
		if (to) chooseTo(to);
	}

	/** Whole rows or columns. The chosen cell is one of them already. */
	const pickRows = (from: number, to: number): void =>
		view.cells.pick({ row: from, cell: 0 }, { row: to, cell: cells - 1 });
	const pickColumns = (from: number, to: number): void =>
		view.cells.pick({ row: 0, cell: from }, { row: rows.length - 1, cell: to });

	/** As many rows as are in view, but for one that one knows again. */
	const inView = (): number =>
		Math.max(1, Math.floor((down - band) / (list.scrollHeight / rows.length)) - 2);

	export const takeKeys = (): void => grid.focus({ preventScroll: true });

	function write(isNew: boolean): void {
		if (!chosen) return;
		view.cells.unpick();
		writing = { of: view, line: rows[chosen.row].id, cell: chosen.cell, isNew };
		// At once: the letter that was typed goes into the field then, also one that takes two keys.
		flushSync();
	}

	/** The field is left by a key: the table has the keyboard again. */
	function stop(): void {
		writing = null;
		flushSync();
		takeKeys();
	}

	function save({ of, line, cell }: Writing, text: string, way: Way | null): void {
		if (way) stop();
		else writing = null;
		of.cells.writeCell({ line, cell }, text, way === null);
		if (way) go(way);
	}

	const WAYS: Readonly<Partial<Record<string, Way>>> = {
		ArrowLeft: 'left',
		ArrowRight: 'right',
		ArrowUp: 'up',
		ArrowDown: 'down',
		PageUp: 'up',
		PageDown: 'down',
	};

	/** On a Mac signs such as `@` are typed with Alt. */
	const isMac = navigator.platform.startsWith('Mac');

	/** Whether a letter or another sign is typed, or the first half of one. */
	const isTyped = (e: KeyboardEvent): boolean =>
		e.key === 'Dead' ||
		(e.key.length === 1 &&
			(e.getModifierState('AltGraph') || !(e.ctrlKey || e.metaKey || (e.altKey && !isMac))));

	/**
	 * Wherever the keyboard is, also on the page above, but on a button or in a field: these have their own use of it. It
	 * is asked before the app's other keys, for a letter that is typed means none of them here.
	 */
	function onkeydown(e: KeyboardEvent): void {
		const target = e.target as Element;
		isAskedByKey = false;
		const key = keyIn(TABLE_KEYS, e);
		// From a cell that is written in, too: that is taken as it is left.
		if (key === 'find' && (isField(target) || !takesKeys(target))) {
			e.preventDefault();
			return onfind();
		}
		if (e.isComposing || takesKeys(target) || target.closest?.('button, a, [role=separator]'))
			return;
		isAskedByKey = e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);
		if (!key || key === 'find') {
			if (!isTyped(e)) return;
			write(true);
			e.stopPropagation();
			return;
		}
		if (key === 'next' || key === 'before') {
			// After the last cell, or before the first, it goes on to what stands beside the table.
			if (!grid.contains(target) || !go(key)) return;
		} else if (key === 'write') write(false);
		else if (key === 'empty') emptyCells(view);
		else if (key === 'unpick') {
			// With one cell alone it is the way back to the page.
			if (!area) return;
			view.cells.unpick();
		} else if (key === 'all') pickColumns(0, cells - 1);
		else if (key === 'more') goTo(WAYS[e.key]!);
		else if (key === 'moreFar') {
			const isFar = e.ctrlKey || e.metaKey;
			if (e.key === 'Home') goTo(isFar ? 'start' : 'rowStart');
			else if (e.key === 'End') goTo(isFar ? 'end' : 'rowEnd');
			else goTo(WAYS[e.key]!, inView());
		} else if (key === 'checkRow') {
			// Held down it would say of row after row that it is right.
			if (!e.repeat) onfollow(view.cells.checkRow());
		} else if (key === 'moveRight' || key === 'moveLeft') onfollow(view.cells.changeTable(key));
		else if (key === 'ends') go(e.key === 'Home' ? 'rowStart' : 'rowEnd');
		else if (key === 'corners') go(e.key === 'Home' ? 'start' : 'end');
		else go(WAYS[e.key]!, key === 'screens' ? inView() : 1);
		if (key !== 'write') takeKeys();
		e.preventDefault();
		e.stopPropagation();
	}

	/** Not in a field: that one has its own text to choose in. */
	const isField = (target: EventTarget | null): boolean => target instanceof HTMLTextAreaElement;

	/** Where a press or the pointer is: a cell, or the number of a row or of a column. */
	function placeOf(
		target: EventTarget | null,
	): { on: 'cells' | 'rows' | 'columns'; at: Spot } | null {
		const { column } = (target as Element).closest<HTMLElement>('th[data-column]')?.dataset ?? {};
		if (column) return { on: 'columns', at: { row: chosen?.row ?? 0, cell: Number(column) } };
		const hit = targetOf(target);
		const row = rows.findIndex(({ id }) => id === hit?.line);
		if (row < 0) return null;
		return { on: hit?.cell ? 'cells' : 'rows', at: { row, cell: hit?.cell?.cell ?? 0 } };
	}

	/** What was pressed on and is being dragged from. */
	let dragged: ReturnType<typeof placeOf> = null;

	/**
	 * A press chooses, and not the click after it: what is written in a field is taken with the press, which can move the
	 * columns. On the number of a row or a column it chooses all of it. Says whether it was on any of them.
	 */
	function press(target: EventTarget | null): boolean {
		dragged = null;
		if (isField(target)) return false;
		const place = placeOf(target);
		if (!place) return false;
		choose(place.at);
		dragged = place;
		reach(place);
		return true;
	}

	/** Choose all from what was pressed on to there. */
	function reach({ at }: { at: Spot }): void {
		if (!dragged) return;
		if (dragged.on === 'cells') chooseTo(at);
		else if (dragged.on === 'rows') pickRows(dragged.at.row, at.row);
		else pickColumns(dragged.at.cell, at.cell);
	}

	/** A press with Shift: from the chosen cell to there, or its row or column with those between. */
	function pressTo(target: EventTarget | null): void {
		const place = placeOf(target);
		if (isField(target) || !place || !chosen) return;
		dragged = { on: place.on, at: chosen };
		reach(place);
	}

	/** The pointer is held down and has come to another cell. */
	function drag({ target, buttons }: PointerEvent): void {
		if (!(buttons & 1)) dragged = null;
		const place = dragged && placeOf(target);
		if (!dragged || !place) return;
		// From a row's number the pointer goes along the rows wherever in them it is.
		if (dragged.on === 'cells' && place.on === 'columns') return;
		if (dragged.on === 'columns' && place.on === 'rows') return;
		reach(place);
	}

	/** How long the table stands still between two rows or columns while the pointer is held outside of it. */
	const STEP = 50;
	let onward: ReturnType<typeof setInterval> | undefined;

	/** Dragged out of the table: it moves that way, one row or column after the other, until the pointer is back or let go. */
	function dragBeyond({ clientX: x, clientY: y, buttons }: PointerEvent): void {
		clearInterval(onward);
		if (!dragged || !(buttons & 1)) return;
		const { on } = dragged;
		const { x: from, y: top } = list.getBoundingClientRect();
		const ways: Way[] = [];
		if (on !== 'columns') {
			if (y < top + band) ways.push('up');
			else if (y > top + down) ways.push('down');
		}
		if (on !== 'rows') {
			if (x < from + numbers) ways.push('left');
			else if (x > from + across) ways.push('right');
		}
		if (ways.length === 0) return;
		onward = setInterval(() => {
			for (const way of ways) {
				const to = stepIn({ rows: rows.length, cells }, view.cells.corner, way);
				if (!to) continue;
				reach({ at: to });
				// Of a whole row or column that part which is in view.
				const seen = on === 'rows' ? { ...to, cell: 0 } : on === 'columns' ? { ...to, row: 0 } : to;
				const cell = elementAt(seen);
				if (cell) comeIntoView(cell);
			}
		}, STEP);
	}

	const comeIntoView = (cell: Element): void => bringIntoView(cell);
	const elementAt = ({ row, cell }: Spot): HTMLElement | null =>
		document.getElementById(idOf(rows[row].id, cell));
	const chosenElement = (): HTMLElement | null => chosen && elementAt(chosen);
	$effect(() => {
		// What was changed can have been chosen before.
		const cell = view.changes > 0 && untrack(chosenElement);
		if (cell) comeIntoView(cell);
	});

	/** The text of the chosen cells, to be pasted elsewhere. Says whether there is one: a field copies for itself. */
	function copy(e: ClipboardEvent): boolean {
		if (!chosen || isField(e.target)) return false;
		if (area) {
			const { top, bottom, left, right } = area;
			const texts = rows
				.slice(top, bottom + 1)
				.map(({ text }) => cellTexts(text, cells).slice(left, right + 1));
			e.clipboardData?.setData('text/plain', cellsAsText(texts));
			e.clipboardData?.setData('text/html', cellsAsHtml(texts));
		} else
			e.clipboardData?.setData('text/plain', cellTexts(rows[chosen.row].text, cells)[chosen.cell]);
		e.preventDefault();
		return true;
	}

	function paste(e: ClipboardEvent): void {
		if (!chosen || !e.clipboardData || isField(e.target)) return;
		pasteCells(view, copiedCells(e.clipboardData));
		e.preventDefault();
	}

	/** Firefox tells the page and not the table that has the keyboard, as no text in it is marked. */
	const hasKeyboard = (): boolean => !!grid?.contains(document.activeElement);

	/** What is chosen stays so where the menu is asked for on it, with that cell for the menu to begin from. */
	function pressForMenu(target: EventTarget | null): boolean {
		const place = placeOf(target);
		const [had, corner] = [area, view.cells.corner];
		const isIn = place?.on === 'cells' && had && corner && holds(had, place.at);
		const is = press(target);
		dragged = null;
		if (isIn)
			view.cells.pick(
				{ row: had.top + had.bottom - corner.row, cell: had.left + had.right - corner.cell },
				corner,
			);
		return is;
	}

	/** The menu was asked for with a key, and not with the pointer. */
	let isAskedByKey = false;

	/**
	 * At the pointer, or beside the chosen cell where a key asked for it: with a key the browser tells a place of its own.
	 * WebKit's is the end of the whole table, which may be another row or outside the window.
	 */
	function showMenu(e: MouseEvent): void {
		const isByKey = isAskedByKey;
		isAskedByKey = false;
		// A field has the browser's own menu, to copy and to paste with.
		if (!isByKey && (isField(e.target) || !grid.contains(e.target as Node))) return;
		e.preventDefault();
		if (!isByKey && pressForMenu(e.target)) onmenu(new DOMRect(e.clientX, e.clientY));
		else {
			const cell = chosenElement();
			if (!cell) return;
			comeIntoView(cell);
			onmenu(cell.getBoundingClientRect());
		}
	}

	interface Mark {
		tone: 'warning' | 'accent' | 'success';
		/** It has more cells than most rows, or fewer. */
		isOdd?: boolean;
		about: string;
	}

	/** What the mark beside a row's number says of it, as in the list of lines. */
	function markOf(line: Line): Mark | null {
		const odd = oddInWords(view.fits.get(block), line);
		const isUnsure = stateOf(line) === 'unsure';
		const doubt =
			isUnsure &&
			t(line.edited ? 'row.partly' : 'line.sure', { n: Math.round(line.confidence * 100) });
		if (odd !== null)
			return { tone: 'warning', isOdd: true, about: [odd, doubt].filter(Boolean).join(' ') };
		if (doubt)
			return {
				tone: 'warning',
				about: line.edited ? doubt : `${doubt} ${t('line.sure.check')}`,
			};
		if (line.edited) return { tone: 'accent', about: correctedInWords(line) };
		return line.checked ? { tone: 'success', about: t('line.checked') } : null;
	}

	onMount(() => {
		takeKeys();
		return () => {
			clearInterval(onward);
			// In the list beside the page a cell is chosen alone.
			view.cells.unpick();
		};
	});
</script>

<svelte:document
	oncopy={(e) => hasKeyboard() && copy(e)}
	oncut={(e) => hasKeyboard() && copy(e) && emptyCells(view)}
	onpaste={(e) => hasKeyboard() && paste(e)}
/>

<svelte:window
	onkeydowncapture={onkeydown}
	onpointerdowncapture={() => (isAskedByKey = false)}
	oncontextmenucapture={showMenu}
	onpointermove={dragBeyond}
	onpointerup={() => clearInterval(onward)}
	onpointercancel={() => clearInterval(onward)}
/>

<div
	class="relative isolate h-full overflow-auto"
	bind:this={list}
	bind:clientWidth={across}
	bind:clientHeight={down}
	data-table-list
>
	<!-- svelte-ignore a11y_click_events_have_key_events (its keys are taken at the window) -->
	<table
		class="border-separate border-spacing-0 text-sm leading-6 outline-none select-none"
		role="grid"
		aria-multiselectable="true"
		tabindex="0"
		aria-label={label}
		aria-activedescendant={chosen ? idOf(rows[chosen.row].id, chosen.cell) : undefined}
		style:--band="{band}px"
		style:--numbers="{numbers}px"
		style:--top="{band + (holdsRow ? firstRow : 0)}px"
		style:--left="{numbers + (holdsColumn ? firstColumn : 0)}px"
		bind:this={grid}
		onpointerdown={(e) => {
			// On a Mac a press with Ctrl asks for the menu.
			if (e.button !== 0 || e.pointerType === 'touch' || (isMac && e.ctrlKey)) return;
			if (e.shiftKey) pressTo(e.target);
			else press(e.target);
		}}
		onclick={(e) => {
			// A finger can have come down to move the table.
			if (e instanceof PointerEvent && e.pointerType === 'touch') press(e.target);
		}}
		ondblclick={({ target }) => !isField(target) && write(false)}
		onpointerover={(e) => {
			view.focus.point(targetOf(e.target));
			drag(e);
		}}
		onpointerleave={() => view.focus.point(null)}
	>
		<thead bind:offsetHeight={band}>
			<tr>
				<td
					class="border-border bg-sidebar sticky top-0 left-0 z-30 border-r border-b"
					bind:offsetWidth={numbers}
				></td>
				{#each { length: cells }, i}
					<th
						class={[
							'border-border sticky top-0 border-r border-b px-2 text-center font-mono text-[0.625rem] leading-5 font-normal tabular-nums',
							i === 0 && holdsColumn ? 'left-(--numbers) z-30' : 'z-20',
							(area ? area.left <= i && i <= area.right : i === chosen?.cell)
								? 'bg-accent text-foreground'
								: 'bg-sidebar text-muted-foreground',
							'hover:bg-secondary hover:text-foreground cursor-pointer',
						]}
						scope="col"
						data-column={i}
						bind:offsetWidth={null, (width) => i === 0 && (firstColumn = width ?? 0)}>{i + 1}</th
					>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as line, row (line.id)}
				{const mark = $derived(markOf(line))}
				<!-- Told row by row, so that of a long table only the rows are drawn anew that something changes in. -->
				{const chosenHere = $derived(chosen?.row === row ? chosen.cell : null)}
				{const isIn = $derived(!!area && area.top <= row && row <= area.bottom)}
				{const pointedHere = $derived(
					view.focus.hoveredCell?.line === line.id ? view.focus.hoveredCell.cell : null,
				)}
				{const own = $derived(writing?.of === view && writing.line === line.id ? writing : null)}
				{const isHead = $derived(row === 0 && holdsRow)}
				{const ownCells = $derived(line.text.split('\t').length)}
				<tr
					data-line={line.id}
					data-block={block}
					bind:offsetHeight={null, (height) => row === 0 && (firstRow = height ?? 0)}
				>
					<th
						class={[
							'border-border sticky left-0 min-w-13 border-r border-b px-1.5 align-top font-normal',
							isHead ? 'top-(--band) z-20' : 'z-10',
							chosenHere === null && !isIn
								? 'bg-sidebar text-muted-foreground'
								: 'bg-accent text-foreground',
							'hover:bg-secondary hover:text-foreground cursor-pointer',
						]}
						scope="row"
					>
						<span class="flex h-8 items-center justify-end gap-1.5">
							{#if mark}
								<span {...tip(mark.about)} class="p-1"
									>{#if mark.isOdd}<TriangleAlert
											class="text-warning -mx-0.5 size-3"
											aria-hidden="true"
										/>{:else}<StatusMark size="sm" tone={mark.tone} />{/if}</span
								>
							{/if}
							<span class="font-mono text-[0.625rem] tabular-nums">{row + 1}</span>
						</span>
					</th>
					<LineText {line} {view} {cells}>
						{#snippet as(cell, text, least)}
							{const isHeld = $derived(cell === 0 && holdsColumn)}
							{const isChosen = $derived(cell === chosenHere)}
							{const isPicked = $derived(isIn && left <= cell && cell <= right)}
							{const isWritten = $derived(cell === own?.cell)}
							<td
								id={idOf(line.id, cell)}
								role="gridcell"
								aria-selected={isChosen || isPicked}
								class={[
									'border-border cursor-cell border-r border-b align-top',
									row === 0 && 'font-medium',
									isHead ? 'sticky top-(--band)' : 'scroll-mt-(--top)',
									isHeld ? 'sticky left-(--numbers)' : 'scroll-ml-(--left)',
									!isHead && !isHeld && 'relative',
									isWritten ? 'z-40' : isHead && isHeld ? 'z-20' : (isHead || isHeld) && 'z-10',
									isChosen
										? 'bg-secondary outline-primary outline-2 -outline-offset-2'
										: isPicked
											? 'bg-[color-mix(in_srgb,var(--primary)_25%,var(--card))]'
											: cell === pointedHere
												? 'bg-[color-mix(in_srgb,var(--primary)_15%,var(--card))]'
												: cell >= ownCells
													? 'bg-[color-mix(in_srgb,var(--muted)_60%,var(--card))]'
													: chosenHere === null
														? 'bg-card'
														: 'bg-[color-mix(in_srgb,var(--accent)_55%,var(--card))]',
								]}
								data-cell={cell}
								{@attach isChosen && comeIntoView}
							>
								<div class="max-w-96 px-2 py-1 whitespace-pre-wrap" style:min-width={least}>
									{@render text()}
								</div>
								{#if isWritten}
									{const now = untrack(() => own!)}
									<CellField
										text={cellTexts(line.text, cells)[cell]}
										isNew={now.isNew}
										label={[
											t('table.row', { n: row + 1 }),
											t('cell.is', { n: cell + 1, total: cells }),
										].join(', ')}
										onsave={(written, way) => save(now, written, way)}
										oncancel={stop}
									/>
								{/if}
							</td>
						{/snippet}
					</LineText>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
