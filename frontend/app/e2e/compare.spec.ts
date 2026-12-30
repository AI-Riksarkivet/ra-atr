import { connect, expect, lines, numbers, openExample, test, theLetter } from './fixtures.ts';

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
