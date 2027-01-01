import type { Page } from '@playwright/test';
import { expect, test, theLetter } from './fixtures.ts';

const ROWS = [
	'Utdrag\t182\t\tjanuari',
	'Utdelning\t379\t\tmars',
	'"\t506\t\tmars',
	'Underhåll\t12\t\tmaj',
];

/** The letter that comes with the app, as a table, which has the window to itself. */
async function enlarged(page: Page, all: readonly string[] = ROWS): Promise<void> {
	const letter = await theLetter();
	const lines = all.map((text, i) => ({
		...letter.lines[0]!,
		id: i + 1,
		text,
		words: undefined,
	}));
	const groups = [
		{ ...letter.groups[0]!, blockClass: 'Table', lineIds: lines.map(({ id }) => id) },
	];
	await page.route('**/examples/letter-1882.json', (route) =>
		route.fulfill({ json: { ...letter, lines, groups } }),
	);
	await page.goto('/viewer?volume=examples&page=1');
	await page.locator('[data-action=enlarge-table]').click();
	await expect(page.getByRole('grid')).toBeFocused();
}

const cell = (page: Page, row: number, column: number) =>
	page.getByRole('grid').locator('tbody tr').nth(row).locator('td').nth(column);
const chosen = (page: Page) => page.locator('[role=gridcell][aria-selected=true]');
/** The text of all cells, row by row. */
const texts = (page: Page) =>
	page
		.getByRole('grid')
		.locator('tbody tr')
		.evaluateAll((rows) =>
			rows.map((row) =>
				[...row.querySelectorAll('td')].map((cell) => cell.textContent!.trim()).join('|'),
			),
		);
const AS_READ = ROWS.map((row) => row.replaceAll('\t', '|'));

test('several cells of an enlarged table are chosen, emptied, copied and pasted, each as one step', async ({
	page,
}) => {
	await enlarged(page);
	// With the keys, and further with a press.
	await cell(page, 1, 0).click();
	await page.keyboard.press('Shift+ArrowDown');
	await page.keyboard.press('Shift+ArrowRight');
	await expect(chosen(page)).toHaveText(['Utdelning', '379', '"', '506']);
	await cell(page, 1, 1).click({ modifiers: ['Shift'] });
	await expect(chosen(page)).toHaveText(['Utdelning', '379']);
	// By dragging, back over where it began.
	await cell(page, 2, 1).hover();
	await page.mouse.down();
	await cell(page, 3, 3).hover();
	await expect(chosen(page)).toHaveCount(6);
	await cell(page, 1, 0).hover();
	await page.mouse.up();
	await cell(page, 3, 3).hover();
	await expect(chosen(page)).toHaveText(['Utdelning', '379', '"', '506']);

	await page.keyboard.press('Delete');
	await expect.poll(() => texts(page)).toEqual([AS_READ[0], '|||mars', '|||mars', AS_READ[3]]);
	await expect(page.getByText('4 cells emptied')).toBeVisible();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => texts(page)).toEqual(AS_READ);

	// To the last two rows of the table, and one more: the ditto mark comes as it was.
	await expect(chosen(page)).toHaveCount(4);
	await page.keyboard.press('ControlOrMeta+c');
	await cell(page, 3, 0).click();
	await page.keyboard.press('ControlOrMeta+v');
	await expect
		.poll(() => texts(page))
		.toEqual([...AS_READ.slice(0, 3), 'Utdelning|379||maj', '"|506||']);
	await expect(page.getByText('the table has grown by 1 row')).toBeVisible();
	await expect(chosen(page)).toHaveCount(4);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => texts(page)).toEqual(AS_READ);

	// A whole row and whole columns by their numbers. Escape lets go of them first, and then of the table.
	await page.getByRole('rowheader').nth(2).click();
	await expect(chosen(page)).toHaveText(['"', '506', '', 'mars']);
	await page.locator('th[data-column="1"]').click();
	await page.locator('th[data-column="2"]').click({ modifiers: ['Shift'] });
	await expect(chosen(page)).toHaveCount(8);
	await page.keyboard.press('Escape');
	await expect(chosen(page)).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('grid')).toHaveCount(0);
});

test('what is copied goes to a spreadsheet as cells, and comes from there', async ({ page }) => {
	await enlarged(page);
	const given = await page.getByRole('grid').evaluate((grid) => {
		const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true });
		grid.dispatchEvent(copy);
		return copy.clipboardData!.getData('text/plain');
	});
	expect(given).toBe('Utdrag');
	await cell(page, 1, 1).click();
	await cell(page, 2, 0).click({ modifiers: ['Shift'] });
	const several = await page.getByRole('grid').evaluate((grid) => {
		const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true });
		grid.dispatchEvent(copy);
		return ['text/plain', 'text/html'].map((type) => copy.clipboardData!.getData(type));
	});
	expect(several[0]).toBe('Utdelning\t379\n""""\t506');
	expect(several[1]).toContain('<td>Utdelning</td><td>379</td>');
	// It goes in from the first of the chosen cells on, whichever of them was pressed on.
	await page.getByRole('grid').evaluate((grid) => {
		const paste = new ClipboardEvent('paste', {
			clipboardData: new DataTransfer(),
			bubbles: true,
		});
		// Firefox gives the event a clipboard of its own.
		paste.clipboardData!.setData('text/plain', 'a\tb\r\nc\td\r\n');
		grid.dispatchEvent(paste);
	});
	await expect.poll(() => texts(page)).toEqual([AS_READ[0], 'a|b||mars', 'c|d||mars', AS_READ[3]]);
});

test('empty columns go in one step, and a word is found without leaving the table', async ({
	page,
}) => {
	await enlarged(page);
	await cell(page, 0, 3).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Remove empty columns' }).click();
	await expect
		.poll(() => texts(page))
		.toEqual(['Utdrag|182|januari', 'Utdelning|379|mars', '"|506|mars', 'Underhåll|12|maj']);
	await expect(page.getByText('1 empty column was removed')).toBeVisible();
	await expect(chosen(page)).toHaveText('januari');

	await page.keyboard.press('ControlOrMeta+f');
	const field = page.getByRole('searchbox', { name: 'Search the table' });
	await expect(field).toBeFocused();
	await page.keyboard.type('mars');
	await expect(page.locator('[data-table-finds]')).toHaveText('2');
	await page.keyboard.press('Enter');
	await expect(cell(page, 1, 2)).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('Enter');
	await expect(page.locator('[data-table-finds]')).toHaveText('2 of 2');
	await expect(cell(page, 2, 2)).toHaveAttribute('aria-selected', 'true');
	// A press on an arrow gives the keyboard back to the table.
	await page.getByRole('button', { name: 'The one before' }).click();
	await expect(cell(page, 1, 2)).toHaveAttribute('aria-selected', 'true');
	await expect(page.getByRole('grid')).toBeFocused();
	await page.keyboard.press('ControlOrMeta+f');
	await page.keyboard.press('Enter');
	// Back in the table, at what was found.
	await page.keyboard.press('Escape');
	await expect(page.getByRole('grid')).toBeFocused();
	await page.keyboard.type('juni');
	await page.keyboard.press('Enter');
	await expect(cell(page, 2, 2)).toHaveText('juni');
});

test('a table that is larger than its view moves along while cells are chosen by dragging', async ({
	page,
}) => {
	await enlarged(
		page,
		Array.from({ length: 60 }, (_, i) => `Post ${i}\t${i}\tmars`),
	);
	const list = (await page.locator('[data-table-list]').boundingBox())!;
	await cell(page, 1, 1).hover();
	await page.mouse.down();
	// Held still below the table.
	await page.mouse.move(list.x + 100, list.y + list.height + 3);
	await expect(cell(page, 59, 1)).toBeInViewport();
	await expect(page.locator('[data-cells-chosen]')).toHaveText(/: 59 rows/);
	await page.mouse.up();
	await expect(chosen(page).first()).toHaveText('1');
});

test('the page beside an enlarged table can be seen through the magnifying glass', async ({
	page,
}) => {
	await enlarged(page);
	const lens = page.getByRole('button', { name: 'Magnifier' });
	await lens.click();
	// The keys are the table's still, and its letters are written in the cells.
	await expect(page.getByRole('grid')).toBeFocused();
	await page.getByTestId('page-stage').hover();
	await expect(page.getByTestId('lens')).toBeVisible();
	await lens.click();
	await expect(page.getByTestId('lens')).toHaveCount(0);
});

const paneOf = async (page: Page, pane: 'before' | 'main') =>
	(await page.locator(`[data-large-table] [data-pane=${pane}]`).boundingBox())!;

test('the page stands beside an enlarged table, and has the room that the table leaves', async ({
	page,
}) => {
	await enlarged(page);
	const [beside, table] = [await paneOf(page, 'before'), await paneOf(page, 'main')];
	expect(beside.x + beside.width).toBeLessThan(table.x);
	expect(beside.height).toBeCloseTo(table.height, 0);
	expect(beside.width).toBeGreaterThan(table.width);
	await page.getByRole('separator', { name: 'Width of the page' }).press('ArrowLeft');
	await expect.poll(async () => (await paneOf(page, 'before')).width).toBeLessThan(beside.width);
});

test('the page stands above an enlarged table that needs the whole width', async ({ page }) => {
	const wide = Array.from({ length: 24 }, () => 'Anders Persson').join('\t');
	await enlarged(page, [wide, wide]);
	const [above, table] = [await paneOf(page, 'before'), await paneOf(page, 'main')];
	expect(above.y + above.height).toBeLessThan(table.y);
	expect(above.width).toBeCloseTo(table.width, 0);
});
