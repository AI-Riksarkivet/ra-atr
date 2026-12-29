import { connect, expect, lines, numbers, openExample, test, theLetter } from './fixtures.ts';

test('two readings are compared, the better lines taken over, and the page is whole when one leaves', async ({
	page,
	server,
}) => {
	// The letter as another version of the page reader has it: two of its lines are right now.
	const text = (await theLetter()).lines.map((line) => line.text);
	text[1] = 'Älskade Syster samt Svåger';
	text[2] = 'Må godt är min önskan';
	server.model = 'Gabriel/diffu-nemotron-parse-htr';
	server.answer = `<x_0.09><y_0.09>${text.join('\n')}<x_0.97><y_0.97><class_Text>`;

	await openExample(page, 1);
	await connect(page, server);
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	await expect(lines(page).nth(2)).toContainText('Må godt är min önskan');

	await page.getByRole('radio', { name: 'Compare' }).click();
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

	await page.getByRole('radio', { name: 'Lines' }).click();
	await expect(lines(page)).toHaveCount(17);
	await expect(lines(page).nth(1)).toContainText('Ölstrade Systersamt Svåger');
	await expect(lines(page).nth(2)).toContainText('Må godt är min önskan');
	await expect(numbers(page)).toHaveCount(1);
});
