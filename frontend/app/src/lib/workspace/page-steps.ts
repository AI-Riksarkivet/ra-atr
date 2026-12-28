/**
 * Where a key leads from the page `from`, among scans that stand in rows of `inRow` and have each their page or their
 * two: the arrow keys, Home and End, and Page Up and Page Down by `rows` rows. Up and down it stays on its side of an
 * opening. Undefined where there is nothing further that way, and for any other key.
 */
export function stepFrom<Page>(
	scans: readonly (readonly Page[])[],
	from: Page,
	key: string,
	inRow: number,
	rows = 1,
): Page | undefined {
	const pages = scans.flat();
	const at = pages.indexOf(from);
	if (at < 0) return undefined;
	const last = scans.length - 1;
	const scan = scans.findIndex((pages) => pages.includes(from));
	const side = scans[scan].indexOf(from);
	const row = Math.floor(scan / inRow);

	/** The last row may be too short to have one just below. */
	function byRows(n: number): Page | undefined {
		const to = Math.min(Math.max(0, row + n), Math.floor(last / inRow));
		if (to === row) return undefined;
		const there = scans[Math.min(to * inRow + (scan % inRow), last)];
		return there[Math.min(side, there.length - 1)];
	}

	switch (key) {
		case 'ArrowLeft':
			return pages[at - 1];
		case 'ArrowRight':
			return pages[at + 1];
		case 'ArrowUp':
			return byRows(-1);
		case 'ArrowDown':
			return byRows(1);
		case 'PageUp':
			return byRows(-rows);
		case 'PageDown':
			return byRows(rows);
		case 'Home':
			return pages[0];
		case 'End':
			return pages.at(-1);
		default:
			return undefined;
	}
}
