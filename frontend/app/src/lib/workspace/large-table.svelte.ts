/**
 * Whether a table of the open page has the window to itself, with its page above it, and which one. It goes on from page
 * to page, until the person leaves it.
 */
import type { CellRef, PageTarget } from '@ra-atr/page-viewer';
import type { TextView } from './text-view.svelte.ts';

/** The table that is shown: the one that something is chosen in, else the one that was there `before`, else the first. */
export function tableOn(view: TextView, before?: string): string | null {
	const { chosenLine, chosenGroup } = view.focus;
	const chosen = view.groupOf(chosenLine)?.id ?? chosenGroup;
	const all = [chosen, before, ...view.tables.keys()];
	return all.find((id) => id != null && view.tables.has(id)) ?? null;
}

/**
 * Have a cell of that table chosen. Where none is: the first of the row that is, else the one that was `last`, as after a
 * press beside the table, else the table's first. Null where nothing had to be chosen.
 */
export function chooseIn(view: TextView, block: string, last?: CellRef | null): PageTarget | null {
	const { chosenLine, chosenCell } = view.focus;
	const rows = view.rowsOf(block).map(({ id }) => id);
	if (rows.length === 0 || rows.includes(chosenCell?.line ?? -1)) return null;
	const row = rows.find((id) => id === chosenLine);
	const isThere = row === undefined && last && rows.includes(last.line);
	const cell = isThere ? last : { line: row ?? rows[0], cell: 0 };
	return view.choose({ group: block, line: cell.line, cell });
}

/** Go to the next row that has more cells than most, or fewer, or to the one before, in the same column. Null for none. */
export function stepOdd(view: TextView, block: string, by: 1 | -1): PageTarget | null {
	const { chosenLine, chosenCell } = view.focus;
	const rows = view.rowsOf(block).map(({ id }) => id);
	const at = rows.indexOf(chosenLine ?? -1);
	const odd = view.fits.get(block)?.odd ?? new Set();
	// From the row that one is in, all round and back to it.
	const round = rows.map((_, i) => rows.at((at + by * (i + 1)) % rows.length)!);
	const line = round.find((id) => odd.has(id));
	if (line === undefined) return null;
	return view.choose({ group: block, line, cell: { line, cell: chosenCell?.cell ?? 0 } });
}

class LargeTable {
	isOn = $state(false);

	/** Give the window to that table, or to the one that is shown where none is named. */
	open(view: TextView, block = tableOn(view)): void {
		if (block === null) return;
		chooseIn(view, block);
		this.isOn = true;
	}

	close(): void {
		this.isOn = false;
	}
}

export const largeTable = new LargeTable();
