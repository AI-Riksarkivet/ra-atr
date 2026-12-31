import { connect, expect, lines, numbers, openExample, test, theLetter } from './fixtures.ts';
import { writeFile } from 'node:fs/promises';

test('two readings are compared, the better lines taken over, and the page is whole when one leaves', async ({
	page,
	server,
}) => {
	// The letter as another version of the page reader has it: two of its lines are right now.
	const text = (await theLetter()).lines.map((line) => line.text);
	text[0] = 'Monmouth den 29/1 1882.';
	text[1] = 'Älskade Syster samt Svåger';
	server.model = 'Gabriel/diffu-nemotron-parse-htr';
	server.answer = `<x_0.09><y_0.09>${text.join('\n')}<x_0.97><y_0.97><class_Text>`;

	await openExample(page, 1);
	await connect(page, server);
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	await expect(lines(page).nth(1)).toContainText('Älskade Syster samt Svåger');

	await page.locator('[data-action=compare]').click();
	// The button is gone; the keyboard is on the one that leads back.
	await expect(page.getByRole('button', { name: 'Stop comparing' })).toBeFocused();
	const apart = page.locator('[data-compared=apart]');
	await expect(apart).toHaveCount(2);
	await apart.last().getByRole('button', { name: 'Use this line' }).click();
	await expect(apart).toHaveCount(1);
	await page.keyboard.press('Control+z');
	await expect(apart).toHaveCount(2);
	// The same with the keyboard: to the next difference, and over with it.
	await apart.last().click();
	await page.keyboard.press('Shift+D');
	await page.keyboard.press('t');
	await expect(apart).toHaveCount(1);

	await page.getByRole('button', { name: 'Stop comparing' }).click();
	await expect(page.locator('[data-action=compare]')).toBeFocused();
	await expect(lines(page)).toHaveCount(17);
	await expect(lines(page).nth(0)).toContainText('Mommouth den 29/1882.');
	await expect(lines(page).nth(1)).toContainText('Älskade Syster samt Svåger');
	await expect(numbers(page)).toHaveCount(1);
});

test('what a person has corrected is held against what was read, and two former texts against each other', async ({
	page,
	server,
}) => {
	await openExample(page, 1);
	await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
	await page.keyboard.type('Älskade');
	await page.keyboard.press('Enter');

	// The page has no other text: it is what the model had read that stands beside it.
	await page.locator('[data-action=compare]').click();
	const apart = page.locator('[data-compared=apart]');
	await expect(apart).toHaveCount(1);
	await expect(apart).toContainText('Älskade');
	await expect(apart).toContainText('Ålstrade');
	await expect(page.getByRole('columnheader', { name: /As it was read/ })).toBeVisible();
	await page.getByRole('button', { name: 'Stop comparing' }).click();

	server.answer = '<x_0.09><y_0.09>Another reading<x_0.97><y_0.97><class_Text>';
	await connect(page, server);
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	await expect(lines(page)).toHaveText([/Another reading/]);
	await page.locator('[data-action=compare]').click();
	await page.locator('[data-action=compare-with]').click();
	await page.getByRole('menuitemradio', { name: /As it was read/ }).click();
	await page.locator('[data-action=compare-left]').click();
	await page.getByRole('menuitemradio', { name: /1 corrected|Swemotron/ }).click();
	await expect(apart).toHaveCount(1);
	await expect(apart).toContainText('Älskade');
	// Neither of them is on the page: there is nothing to take over.
	await expect(page.getByRole('button', { name: 'Use this line' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Use this text' })).toHaveCount(0);
	await page.keyboard.press('d');
	await expect(apart.locator('[aria-current=true]')).toHaveCount(1);
});

test('a typed text gets its places from what a model has read of the page', async ({
	page,
}, info) => {
	const typed = info.outputPath('letter.txt');
	await writeFile(typed, ['Monmouth den 29/1 1882.', '', 'Älskade Syster samt Svåger'].join('\n'));
	await openExample(page, 1);
	await page.locator('[data-action=versions]').click();
	const asked = page.waitForEvent('filechooser');
	await page.locator('[data-versions] [data-action=import]').click();
	await (await asked).setFiles(typed);
	await page.getByRole('button', { name: 'Use this text' }).click();
	await page.getByRole('button', { name: 'Stop comparing' }).click();
	await expect(lines(page)).toHaveCount(2);
	await expect(page.getByText('Place not known')).toHaveCount(0);
	// Each of its regions has a frame on the page, the second one below the first.
	const tops = () =>
		numbers(page).evaluateAll((all) => all.map((each) => each.getBoundingClientRect().top));
	await expect.poll(async () => (await tops()).length).toBe(2);
	const [first, second] = await tops();
	expect(second).toBeGreaterThan(first!);
});
