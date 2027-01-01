import type { Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { expect, openFiles, scan, test, turn } from './fixtures.ts';

/** In place of the model of 95 MB: a network with its ways in and out that takes everything for a seal. */
const SEAL =
	'CAg6xQEKLQoMcGl4ZWxfdmFsdWVzEgFzIglSZWR1Y2VTdW0qDwoIa2VlcGRpbXMYAKABAgoOCgFzCgF6EgFhIgNNdWwKEgoBYQoBaxIFa2luZHMiA0FkZBIBZyohCAYQAUIBa0oYAACAPwAAAAAAAAAAAAAAAAAAAAAAAAAAKgsQAUIBekoEAAAAAFooCgxwaXhlbF92YWx1ZXMSGAoWCAESEgoCCAIKAggDCgMI4AEKAwjgAWITCgVraW5kcxIKCggIARIECgIIBkIECgAQEQ==';

/** In place of the 284 MB of the model for similar pictures: a picture is what its patches are on the whole. */
const EYE =
	'CAg6+AEKOwoMcGl4ZWxfdmFsdWVzEgFtIgpSZWR1Y2VNZWFuKgsKBGF4ZXNAAaABByoPCghrZWVwZGltcxgAoAECCiMKAW0KAWEKAWIKAXgSDmltYWdlX2ZlYXR1cmVzIgVTbGljZRIDZXllKgoIARAHOgEAQgFhKgsIARAHOgKABEIBYioKCAEQBzoBAUIBeFohCgxwaXhlbF92YWx1ZXMSEQoPCAESCwoCCAEKAAoDCIAGWiYKEnBpeGVsX3Bvc2l0aW9uX2lkcxIQCg4IBxIKCgIIAQoACgIIAmIfCg5pbWFnZV9mZWF0dXJlcxINCgsIARIHCgAKAwiABEIECgAQDQ==';
const MODEL =
	'CAg6iAIKLAoOaW1hZ2VfZmVhdHVyZXMKAXASEnNlbnRlbmNlX2VtYmVkZGluZyIDUGFkEgVtb2RlbCoOCAQQBzoFAAAAgAJCAXBaGQoJaW5wdXRfaWRzEgwKCggHEgYKAggBCgBaHgoOYXR0ZW50aW9uX21hc2sSDAoKCAcSBgoCCAEKAFofCg5pbWFnZV9mZWF0dXJlcxINCgsIARIHCgAKAwiABFofCg52aWRlb19mZWF0dXJlcxINCgsIARIHCgAKAwiABFofCg5hdWRpb19mZWF0dXJlcxINCgsIARIHCgAKAwiABGIjChJzZW50ZW5jZV9lbWJlZGRpbmcSDQoLCAESBwoACgMIgAZCBAoAEA0=';

const region = (kind: string, id: string, [x, y, w, h]: number[], text = '') =>
	`<${kind} id="${id}"><Coords points="${x},${y} ${x! + w!},${y} ${x! + w!},${y! + h!} ${x},${y! + h!}"/>${text}</${kind}>`;

/** Two scans: a letter with two pictures and a caption, and one on which there is nothing else than a picture. */
async function openPictures(page: Page, pathOf: (name: string) => string): Promise<void> {
	const caption = `<TextLine id="l"><Coords points="300,1000 900,1000 900,1060 300,1060"/><TextEquiv><Unicode>The seal of the town</Unicode></TextEquiv></TextLine>`;
	const files = {
		'letter-1882': [
			region('ImageRegion', 'a', [300, 400, 755, 500]),
			region('TextRegion', 'c', [300, 1000, 600, 60], caption).replace(' id', ' type="caption" id'),
			region('ImageRegion', 'b', [300, 1400, 400, 500]),
		],
		'royal-letter': [region('ImageRegion', 'a', [200, 200, 500, 400])],
	};
	const paths = await Promise.all(
		Object.entries(files).map(async ([name, regions]) => {
			const path = pathOf(`${name}.xml`);
			await writeFile(
				path,
				`<PcGts><Page imageFilename="${name}.jpg">${regions.join('')}</Page></PcGts>`,
			);
			return [scan(name), path];
		}),
	);
	await openFiles(page, ...paths.flat());
	await page.getByRole('radio', { name: 'Pictures' }).click();
}

const pictures = (page: Page) => page.getByRole('list', { name: 'Pictures' }).getByRole('article');

test('the pictures of a volume stand side by side, and each leads to its place', async ({
	page,
}, testInfo) => {
	await openPictures(page, (name) => testInfo.outputPath(name));
	await expect(pictures(page)).toHaveCount(3);
	await expect(pictures(page).locator('img')).toHaveCount(3);
	await expect(pictures(page).first()).toContainText('The seal of the town');
	// It is the caption of the one that it stands below.
	await expect(pictures(page).nth(1)).not.toContainText('The seal of the town');

	await pictures(page).nth(1).getByRole('button', { name: 'Picture' }).click();
	await page.getByRole('menuitemradio', { name: 'Map' }).click();
	await expect(pictures(page).nth(1)).toHaveAccessibleName('Map, Page 1');
	await turn(page, 'kinds', 'map');
	await expect(pictures(page)).toHaveCount(1);

	await pictures(page).getByRole('link').click();
	await expect(page.getByRole('button', { name: /^More for 3 Map/ })).toBeVisible();
	await expect(
		page.getByRole('tree', { name: 'What was read' }).locator('[aria-selected=true]'),
	).toContainText('Map');
	await page.goBack();
	await expect(pictures(page)).toHaveCount(1);
});

test('a model suggests what they show, and a person says yes or no', async ({ page }, testInfo) => {
	await page.context().route('https://huggingface.co/**/picture-kinds-onnx/**', (route) =>
		route.fulfill({
			body: Buffer.from(SEAL, 'base64'),
			headers: { 'access-control-allow-origin': '*' },
		}),
	);
	await openPictures(page, (name) => testInfo.outputPath(name));
	await expect(pictures(page)).toHaveCount(3);
	await page.getByRole('button', { name: 'Suggest kinds' }).click();
	await expect(pictures(page).getByText('Seal?')).toHaveCount(3);
	await expect(page.getByRole('button', { name: 'Suggest kinds' })).toHaveCount(0);

	// Nothing is a seal before somebody has said so.
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 1');
	await pictures(page).nth(1).getByRole('button', { name: 'No', exact: true }).click();
	await expect(pictures(page).getByText('Seal?')).toHaveCount(2);
	await page.getByRole('button', { name: 'Accept 2 suggestions' }).click();
	await expect(page.getByRole('article', { name: /^Seal, Page/ })).toHaveCount(2);
	await expect(page.getByText('Kind set: 2 pictures on 2 pages')).toBeVisible();
	await page.getByRole('button', { name: 'Undo' }).last().click();
	await expect(page.getByRole('article', { name: /^Seal, Page/ })).toHaveCount(0);
	await expect(pictures(page).getByText('Seal?')).toHaveCount(2);
});

test('it is said when the model cannot be fetched, and can be tried again', async ({
	page,
}, testInfo) => {
	await openPictures(page, (name) => testInfo.outputPath(name));
	await page.getByRole('button', { name: 'Suggest kinds' }).click();
	await expect(page.getByText('The model could not be fetched. Try again.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Suggest kinds' })).toBeEnabled();
});

test('the pictures most like one of them come first, and the model looks at each only once', async ({
	page,
}, testInfo) => {
	let fetched = 0;
	await page.context().route('https://huggingface.co/**/embeddinggemma-2-ONNX/**', (route) => {
		fetched++;
		const file = route.request().url().split('/').at(-1)!;
		const graph = file.startsWith('vision') ? EYE : MODEL;
		return route.fulfill({
			// The weights are in the graphs here.
			body: file.endsWith('_data') ? Buffer.from([0]) : Buffer.from(graph, 'base64'),
			headers: { 'access-control-allow-origin': '*' },
		});
	});
	await openPictures(page, (name) => testInfo.outputPath(name));
	await expect(pictures(page)).toHaveCount(3);
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 1');

	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(page.getByText('Those most like the picture on page 2 come first')).toBeVisible();
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 2');
	await expect(pictures(page)).toHaveCount(3);
	await page.getByRole('button', { name: 'Show in page order' }).click();
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 1');

	await page.reload();
	const before = fetched;
	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 2');
	expect(fetched).toBe(before);
});

test("a person's own server tells which pictures are alike, and no model is downloaded", async ({
	page,
}, testInfo) => {
	const sent: string[] = [];
	await page.context().route('**/similar/v1/**', (route) => {
		const request = route.request();
		if (request.url().endsWith('/models'))
			return route.fulfill({ json: { data: [{ id: 'embeddinggemma-2' }] } });
		const [{ content }] = request.postDataJSON().messages;
		sent.push(content[0].image_url.url.slice(0, 11));
		// Those that are looked at first are the one that was asked for, and then those of the first page.
		const embedding = Array.from({ length: 768 }, (_, i) => (i === sent.length % 2 ? 1 : 0));
		return route.fulfill({ json: { data: [{ embedding }] } });
	});
	await openPictures(page, (name) => testInfo.outputPath(name));
	await page.getByRole('button', { name: /^Reads on/ }).click();
	const dialog = page.getByRole('dialog', { name: 'Read with' });
	await dialog.getByRole('tab', { name: 'On a server' }).click();
	const own = dialog.getByRole('region', { name: 'Find similar pictures' });
	await own.getByRole('textbox', { name: 'Address' }).fill('/similar');
	await own.getByRole('button', { name: 'Connect', exact: true }).click();
	await expect(own.getByText('EmbeddingGemma 2', { exact: true })).toBeVisible();
	await dialog.getByRole('button', { name: 'Done' }).click();

	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(page.getByText('Those most like the picture on page 2 come first')).toBeVisible();
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 2');
	expect(sent).toEqual(Array(3).fill('data:image/'));
});
