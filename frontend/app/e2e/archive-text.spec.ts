/** What Riksarkivet has transcribed already is on its pages, and can be searched. The archive is a stand-in. */
import { readFile } from 'node:fs/promises';
import { expect, scan, test } from './fixtures.ts';

const PICTURES = 'https://lbiiif.riksarkivet.se';
const TEXTS = 'https://sok.riksarkivet.se';
test.use({ mayAsk: [PICTURES, TEXTS] });

const size = { width: 1000, height: 1400 };
const nameOf = (n: number) => `R0000001_${String(n).padStart(5, '0')}`;
const SAID = ['Anno 1676 den 3 Maji', 'hölls laga ting', 'vittnade Karin Larsdotter'];
const alto = (words: string) => `<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#">
<Description><MeasurementUnit>pixel</MeasurementUnit></Description><Layout>
<Page ID="p" PHYSICAL_IMG_NR="1" WIDTH="1000" HEIGHT="1400"><PrintSpace HPOS="0" VPOS="0" WIDTH="1000" HEIGHT="1400">
<TextBlock ID="b" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40"><TextLine ID="l" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40">
<String CONTENT="${words}" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40"/></TextLine></TextBlock>
</PrintSpace></Page></Layout></alto>`;

test('a page that Riksarkivet has transcribed opens with that text, and the rest of the volume can be searched', async ({
	page,
}) => {
	const headers = { 'access-control-allow-origin': '*' };
	const asked: string[] = [];
	let isAway = true;
	const body = await readFile(scan('letter-1882'));
	await page.route(`${PICTURES}/**`, (route) => {
		const { pathname } = new URL(route.request().url());
		if (!pathname.endsWith('/manifest'))
			return route.fulfill({ body, contentType: 'image/jpeg', headers });
		const items = SAID.map((_, i) => ({
			id: `${PICTURES}/arkis!${nameOf(i + 1)}/canvas`,
			...size,
			seeAlso: [{ id: `${TEXTS}/dokument/alto/R000/R0000001/${nameOf(i + 1)}.xml`, type: 'ALTO' }],
		}));
		return route.fulfill({ json: { label: { sv: ['Ett ting'] }, items }, headers });
	});
	await page.route(`${TEXTS}/**`, (route) => {
		const n = Number(/_(\d{5})\.xml$/.exec(route.request().url())![1]);
		if (isAway) return route.fulfill({ status: 503, headers });
		asked.push(nameOf(n));
		return route.fulfill({ body: alto(SAID[n - 1]), contentType: 'text/xml', headers });
	});

	await page.goto('/viewer?volume=R0000001&page=1');
	const text = page.getByRole('complementary', { name: 'What was read' });
	await expect(text.getByText('server with the texts does not answer')).toBeVisible();
	isAway = false;
	await text.getByRole('button', { name: 'Try again' }).click();
	await expect(text.getByText(SAID[0])).toBeVisible();
	await expect(text.getByText('Riksarkivet’s text')).toBeVisible();

	// The last page was not opened, nor is it the next one.
	expect(asked).not.toContain(nameOf(3));
	await page.locator('[data-read-menu]').click();
	await page.getByRole('menuitem', { name: 'Fetch Riksarkivet’s text' }).click();
	await expect(page.getByText('Riksarkivet’s text is here')).toBeVisible();
	await page.goto('/search');
	await page.getByRole('searchbox').first().fill('Larsdotter');
	await expect(page.getByText(SAID[2])).toBeVisible();

	// It is kept, and not fetched once more.
	const before = asked.length;
	await page.goto('/viewer?volume=R0000001&page=3');
	await expect(text.getByText(SAID[2])).toBeVisible();
	expect(asked).toHaveLength(before);
	expect(new Set(asked).size).toBe(before);
});
