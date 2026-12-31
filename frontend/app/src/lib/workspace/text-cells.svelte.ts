/** The cells of the table that a person is in: which are chosen, what is written in them, and how the table is built. */
import type { CellRef, PageFocus, PageTarget } from '@ra-atr/page-viewer';
import { edits, type Changed } from '#lib/library/edits.svelte.ts';
import { hasText, rowIn, type Row } from '#lib/library/table-rows.ts';
import type { ImageDocument, Line, LineGroup } from '#lib/types.ts';
import { cellText, cellTexts, fitOf, rowText, type Fit, type Table } from './pieces.ts';
import { canChangeLines } from './remove.ts';
import { areaOf, holds, sizeOf, type Area } from './table-area.ts';
import { emptyColumns, withChange, withWritten, type TableChange } from './table-changes.ts';
import type { Spot } from './table-steps.ts';

/** What it needs of the text's view. */
interface TabledView {
	readonly page: ImageDocument;
	readonly focus: PageFocus;
	readonly tables: ReadonlyMap<string, Table>;
	readonly fits: ReadonlyMap<string, Fit>;
	groupOf(line: number | null): LineGroup | undefined;
	rowsOf(block: string): Line[];
	textOf(line: number): string;
	isUnsure(at: { line: number }): boolean;
	writable(id: number): { line: Line; cells?: number } | null;
	keep(id: number, text: string, left?: boolean): boolean;
	goTo(at: { group: string; line: number }): PageTarget;
	chooseWhere(where: Changed): PageTarget;
}

export class TextCells {
	readonly #view: TabledView;

	constructor(view: TabledView) {
		this.#view = view;
	}

	/** The table that a cell is chosen in, and what a change of it begins with: the cells of its rows. */
	readonly #built: string | undefined = $derived.by(
		() => this.#view.groupOf(this.#view.focus.chosenCell?.line ?? null)?.id,
	);
	readonly #rows: readonly Row[] = $derived.by(() =>
		this.#view.tables.has(this.#built ?? '') ? this.#view.rowsOf(this.#built!).map(rowIn) : [],
	);
	/** How many cells a row of it has, as a rule. */
	readonly #usual: number = $derived.by(() => fitOf(this.#view.rowsOf(this.#built ?? '')).usual);
	/** Where the chosen cell is in it. */
	readonly spot: Spot | null = $derived.by(() => {
		const { chosenCell } = this.#view.focus;
		const row = this.#rows.findIndex(({ line }) => line === chosenCell?.line);
		return row < 0 ? null : { row, cell: chosenCell!.cell };
	});

	/** The corners of the cells that are chosen together, for as long as the person is `at` one of them. */
	#several = $state.raw<{ at: CellRef; from: CellRef; to: CellRef } | null>(null);
	readonly #corners: { from: Spot; to: Spot } | null = $derived.by(() => {
		const { at, from, to } = this.#several ?? {};
		const here = this.#view.focus.chosenCell;
		if (!at || !from || !to || at.line !== here?.line || at.cell !== here.cell) return null;
		const last = (this.#view.tables.get(this.#built ?? '')?.cells ?? 1) - 1;
		const [a, b] = [from, to].map(({ line, cell }) => ({
			row: this.#rows.findIndex((row) => row.line === line),
			cell: Math.min(cell, last),
		}));
		return a!.row < 0 || b!.row < 0 ? null : { from: a!, to: b! };
	});
	/** The chosen cells of the table where they are several; null for one alone. The chosen cell is one of them. */
	readonly area: Area | null = $derived(
		this.#corners && areaOf(this.#corners.from, this.#corners.to),
	);
	/** The corner that moves while more of them are chosen. */
	readonly corner: Spot | null = $derived(this.#corners?.to ?? this.spot);

	/** Choose all cells between these two, one of which the person is at. */
	pick(from: Spot, to: Spot): void {
		const { chosenCell: at } = this.#view.focus;
		const refOf = ({ row, cell }: Spot) => ({ line: this.#rows[row]!.line!, cell });
		const isOne = from.row === to.row && from.cell === to.cell;
		this.#several = at && !isOne ? { at, from: refOf(from), to: refOf(to) } : null;
	}

	/** Choose all up to that one: from where the others began, or else from the chosen cell. */
	pickTo(to: Spot): void {
		const [from, { spot }] = [this.#corners?.from, this];
		if (spot) this.pick(from && holds(areaOf(from, to), spot) ? from : spot, to);
	}

	/** Have the chosen cell chosen alone. */
	unpick(): void {
		this.#several = null;
	}

	/** How many columns of the table have no text at all, and can be removed. */
	readonly emptyColumns: number = $derived.by(() => emptyColumns(this.#rows).length);

	#withChange = (rows: readonly Row[], change: TableChange) =>
		this.spot && withChange(rows, this.spot, change, this.#usual);

	/** Whether the table can be changed so at the chosen cell. */
	canChangeTable(change: TableChange): boolean {
		return canChangeLines(this.#view.page) && this.#withChange(this.#rows, change) !== null;
	}

	/** Change how the table is built, from the chosen cell on, and choose the cell that the person is in then. */
	changeTable(change: TableChange): PageTarget | null {
		const { chosenCell } = this.#view.focus;
		if (!chosenCell || !this.canChangeTable(change)) return null;
		const where = edits.changeTable(this.#view.page, this.#built!, chosenCell, (rows) =>
			this.#withChange(rows, change),
		);
		this.unpick();
		return where && this.#view.chooseWhere(where);
	}

	/**
	 * Take the row of the chosen cell as right, and go on to the table's next one in doubt: one that the model was unsure
	 * of, or with another number of cells than the others. From the last it is round to the first.
	 */
	checkRow(): PageTarget | null {
		const [here, group] = [this.#view.focus.chosenCell?.line, this.#built];
		if (here === undefined || group === undefined || !this.#view.tables.has(group)) return null;
		this.#view.keep(here, this.#view.textOf(here));
		const rows = this.#view.rowsOf(group).map(({ id }) => id);
		const at = rows.indexOf(here);
		const odd = this.#view.fits.get(group)?.odd;
		const next = [...rows.slice(at + 1), ...rows.slice(0, at)].find(
			(line) => odd?.has(line) || this.#view.isUnsure({ line }),
		);
		return this.#view.goTo({ group, line: next ?? here });
	}

	/**
	 * Take what was written in a cell of a table, and say whether that is new. The same text says that the cell is right,
	 * unless the person `left` it. Of the row's other cells it says nothing.
	 */
	writeCell({ line: id, cell }: CellRef, written: string, left = false): boolean {
		const { line, cells } = this.#view.writable(id) ?? {};
		if (!line || !cells || cell >= cells) return false;
		const texts = cellTexts(line.text, cells);
		if (cellText(written) === cellText(texts[cell]))
			return !left && edits.checkCell(this.#view.page, line, cell);
		return this.#view.keep(id, rowText(texts.with(cell, written), line.text.split('\t').length));
	}

	/**
	 * Take what was copied from many cells into the chosen one and those after and below it, row by row and as one change;
	 * where several are chosen, from the first of these on. Says by how many rows and columns the table had to grow for it;
	 * null where nothing of it was new.
	 */
	writeCells(texts: readonly (readonly string[])[]): { rows: number; columns: number } | null {
		const { area, spot } = this;
		const from = area ? { row: area.top, cell: area.left } : spot;
		const size = () =>
			[this.#rows.length, this.#view.tables.get(this.#built ?? '')?.cells ?? 0] as const;
		const [rows, columns] = size();
		if (!from || !this.#writeFrom(from, texts, from)) return null;
		const [rowsNow, columnsNow] = size();
		const wide = Math.max(1, ...texts.map(({ length }) => length));
		this.pick(from, {
			row: Math.min(from.row + texts.length, rowsNow) - 1,
			cell: Math.min(from.cell + wide, columnsNow) - 1,
		});
		return { rows: rowsNow - rows, columns: columnsNow - columns };
	}

	/** Take the text out of all chosen cells, as one change. Says how many of them had one. */
	emptyCells(): number {
		const { area, spot } = this;
		if (!area || !spot) return 0;
		const { top, bottom, left, right } = area;
		const { rows, columns } = sizeOf(area);
		const count = this.#rows
			.slice(top, bottom + 1)
			.flatMap(({ cells }) => cells.slice(left, right + 1))
			.filter(hasText).length;
		const none = Array<string[]>(rows).fill(Array<string>(columns).fill(''));
		return count > 0 && this.#writeFrom({ row: top, cell: left }, none, spot) ? count : 0;
	}

	/** Write these into the table from that cell on, with the person at `at` then. Says whether any of it was new. */
	#writeFrom(from: Spot, texts: readonly (readonly string[])[], at: Spot): boolean {
		const { chosenCell } = this.#view.focus;
		const group = this.#built;
		if (!chosenCell || !group || !canChangeLines(this.#view.page)) return false;
		const usual = this.#usual;
		const where = edits.changeTable(this.#view.page, group, chosenCell, (rows) => {
			const written = withWritten(rows, from, texts, usual);
			return written && { ...written, at };
		});
		if (where) this.#view.chooseWhere(where);
		return where !== null;
	}

	/** Take the text out of the chosen cell. */
	emptyCell(): void {
		const { chosenCell: cell } = this.#view.focus;
		if (!cell || !this.writeCell(cell, '')) return;
		this.#view.focus.choose({ group: this.#view.groupOf(cell.line)!.id, line: cell.line, cell });
	}
}
