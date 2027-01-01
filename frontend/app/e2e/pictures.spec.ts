import type { Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { expect, openFiles, scan, test, turn } from './fixtures.ts';

/** In place of the model of 95 MB: a network with its ways in and out that takes everything for a seal. */
const SEAL =
	'CAg6xQEKLQoMcGl4ZWxfdmFsdWVzEgFzIglSZWR1Y2VTdW0qDwoIa2VlcGRpbXMYAKABAgoOCgFzCgF6EgFhIgNNdWwKEgoBYQoBaxIFa2luZHMiA0FkZBIBZyohCAYQAUIBa0oYAACAPwAAAAAAAAAAAAAAAAAAAAAAAAAAKgsQAUIBekoEAAAAAFooCgxwaXhlbF92YWx1ZXMSGAoWCAESEgoCCAIKAggDCgMI4AEKAwjgAWITCgVraW5kcxIKCggIARIECgIIBkIECgAQEQ==';

/** In place of the 284 MB of the model for similar pictures: a picture is what its patches are on the whole. */
const EYE =
	'CAg6+AEKOwoMcGl4ZWxfdmFsdWVzEgFtIgpSZWR1Y2VNZWFuKgsKBGF4ZXNAAaABByoPCghrZWVwZGltcxgAoAECCiMKAW0KAWEKAWIKAXgSDmltYWdlX2ZlYXR1cmVzIgVTbGljZRIDZXllKgoIARAHOgEAQgFhKgsIARAHOgKABEIBYioKCAEQBzoBAUIBeFohCgxwaXhlbF92YWx1ZXMSEQoPCAESCwoCCAEKAAoDCIAGWiYKEnBpeGVsX3Bvc2l0aW9uX2lkcxIQCg4IBxIKCgIIAQoACgIIAmIfCg5pbWFnZV9mZWF0dXJlcxINCgsIARIHCgAKAwiABEIECgAQDQ==';
/** Of words there is nothing to look at: what it says of them is the same for all, and most like what is dark. */
const MODEL =
	'CAg63QIKNwoOaW1hZ2VfZmVhdHVyZXMKBGF4aXMSA3N1bSIJUmVkdWNlU3VtKg8KCGtlZXBkaW1zGAGgAQIKKQoDc3VtCgRwYWRzCgNvbmUSEnNlbnRlbmNlX2VtYmVkZGluZyIDUGFkEgFtKg0IARAHOgEAQgRheGlzKhEIBBAHOgUAAACAAkIEcGFkcyoNEAEiBAAAgD9CA29uZVoZCglpbnB1dF9pZHMSDAoKCAcSBgoCCAEKAFoeCg5hdHRlbnRpb25fbWFzaxIMCgoIBxIGCgIIAQoAWh8KDmltYWdlX2ZlYXR1cmVzEg0KCwgBEgcKAAoDCIAEWh8KDnZpZGVvX2ZlYXR1cmVzEg0KCwgBEgcKAAoDCIAEWh8KDmF1ZGlvX2ZlYXR1cmVzEg0KCwgBEgcKAAoDCIAEYiUKEnNlbnRlbmNlX2VtYmVkZGluZxIPCg0IARIJCgIIAQoDCIAGQgQKABAN';
/** In place of the 32 MB that cut words into pieces: it knows no word. */
const WORDS = JSON.stringify({
	added_tokens: [],
	normalizer: null,
	pre_tokenizer: { type: 'Whitespace' },
	post_processor: null,
	decoder: null,
	model: {
		type: 'WordPiece',
		vocab: { '[UNK]': 0 },
		unk_token: '[UNK]',
		continuing_subword_prefix: '##',
		max_input_chars_per_word: 100,
	},
});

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

async function serveKinds(page: Page): Promise<void> {
	await page.context().route('https://huggingface.co/**/picture-kinds-onnx/**', (route) =>
		route.fulfill({
			body: Buffer.from(SEAL, 'base64'),
			headers: { 'access-control-allow-origin': '*' },
		}),
	);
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

test('a person says in how many columns the pictures stand, in a volume and in the search', async ({
	page,
}, testInfo) => {
	await openPictures(page, (name) => testInfo.outputPath(name));
	const menu = page.getByRole('button', { name: /^\d+ columns?$/ });
	const high = async () => (await pictures(page).first().boundingBox())!.height;
	await expect(pictures(page).locator('img')).toHaveCount(3);
	const usual = await high();
	const most = Number.parseInt(await menu.innerText(), 10);

	await page.keyboard.press('+');
	await expect(menu).toContainText(`${most - 1} columns`);
	expect(await high()).toBeGreaterThan(usual);
	await page.keyboard.press('0');
	await expect(menu).toContainText(`${most} columns`);

	await menu.click();
	await page.getByRole('radio', { name: '2', exact: true }).click();
	await page.keyboard.press('Escape');
	await expect(menu).toContainText('2 columns');
	// The same in the search, and the pages keep their own number.
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await page.getByRole('radio', { name: 'Pictures' }).click();
	await expect(menu).toContainText('2 columns');
	await expect(pictures(page)).toHaveCount(3);
	const top = async (n: number) => (await pictures(page).nth(n).boundingBox())!.y;
	expect(await top(1)).toBe(await top(0));
	expect(await top(2)).toBeGreaterThan(await top(0));
});

test('a model suggests what they show, and a person says yes or no', async ({ page }, testInfo) => {
	await serveKinds(page);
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

/** The model for what pictures are like, at its address; each file that is asked for is noted. */
async function serveModel(page: Page): Promise<string[]> {
	const fetched: string[] = [];
	await page.context().route('https://huggingface.co/**/embeddinggemma-2-ONNX/**', (route) => {
		const file = route.request().url().split('/').at(-1)!;
		fetched.push(file);
		const graph = Buffer.from(file.startsWith('vision') ? EYE : MODEL, 'base64');
		// The weights are in the graphs here.
		const body = file.endsWith('_data') ? Buffer.from([0]) : graph;
		return route.fulfill({
			body: file === 'tokenizer.json' ? WORDS : body,
			headers: { 'access-control-allow-origin': '*' },
		});
	});
	return fetched;
}

test('the pictures most like one of them come first, and the model looks at each only once', async ({
	page,
}, testInfo) => {
	const fetched = await serveModel(page);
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
	const before = fetched.length;
	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 2');
	expect(fetched).toHaveLength(before);
	expect(fetched).not.toContain('tokenizer.json');
});

test("a person's own server tells which pictures are alike, and no model is downloaded", async ({
	page,
}, testInfo) => {
	const sent: string[] = [];
	await page.context().route('**/similar/v1/**', (route) => {
		const request = route.request();
		if (request.url().endsWith('/models'))
			return route.fulfill({ json: { data: [{ id: 'embeddinggemma-2' }] } });
		const { messages, input } = request.postDataJSON();
		sent.push(input ? input[0] : messages[0].content[0].image_url.url.slice(0, 11));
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

	// It is asked for the words alone: it has seen the pictures.
	const field = page.getByRole('searchbox', { name: 'Find pictures of' });
	await field.fill('a seal');
	await field.press('Enter');
	await expect(page.getByText('Those that fit “a seal” best come first')).toBeVisible();
	expect(sent.slice(3)).toEqual(['task: search result | query: a seal']);
});

test('the pictures that show what is written come first', async ({ page }, testInfo) => {
	const fetched = await serveModel(page);
	await openPictures(page, (name) => testInfo.outputPath(name));
	const field = page.getByRole('searchbox', { name: 'Find pictures of' });
	const find = page.getByRole('button', { name: 'Find', exact: true });
	await expect(find).toBeDisabled();
	await field.fill('a seal');
	await find.click();
	await expect(page.getByText('Those that fit “a seal” best come first')).toBeVisible();
	await expect(pictures(page)).toHaveCount(3);
	expect(fetched).toContain('tokenizer.json');

	// Another word needs no look at the pictures, and to ask for what is like one of them takes the words away.
	const before = fetched.length;
	await field.fill('a map');
	await field.press('Enter');
	await expect(page.getByText('Those that fit “a map” best come first')).toBeVisible();
	expect(fetched).toHaveLength(before);
	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(page.getByText(/^Those most like the picture on page/)).toBeVisible();
	await expect(field).toHaveValue('');

	await field.fill('a seal');
	await field.press('Enter');
	await expect(page.getByText('Those that fit “a seal” best come first')).toBeVisible();
	await field.press('Escape');
	await expect(page.getByText(/come first$/)).toHaveCount(0);
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 1');
});

test('a picture of one’s own finds those like it, and is not added to the volume', async ({
	page,
}, testInfo) => {
	await serveModel(page);
	await openPictures(page, (name) => testInfo.outputPath(name));
	const own = page.locator('[data-own-picture]');
	await own.setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('no') });
	await expect(page.getByText('This file could not be opened as a picture')).toBeVisible();

	await own.setInputFiles(scan('letter-1882'));
	await expect(page.getByText('Those most like your picture come first')).toBeVisible();
	await expect(page.getByRole('img', { name: 'letter-1882.jpg' })).toBeVisible();
	await expect(pictures(page)).toHaveCount(3);
	await page.getByRole('button', { name: 'Show in page order' }).click();
	await expect(page.getByRole('img', { name: 'letter-1882.jpg' })).toHaveCount(0);
	await expect(pictures(page).first()).toHaveAccessibleName('Picture, Page 1');
});

test('what a picture is taken for is asked on its page as on its card', async ({
	page,
}, testInfo) => {
	await serveKinds(page);
	await openPictures(page, (name) => testInfo.outputPath(name));
	await page.getByRole('button', { name: 'Suggest kinds' }).click();
	await expect(page.getByRole('button', { name: 'Accept 3 suggestions' })).toBeVisible();
	await pictures(page).first().getByRole('link').click();
	const asked = page.locator('[data-block] [data-suggested="seal"]');
	await expect(asked).toHaveCount(2);
	await asked.first().getByRole('button', { name: 'Yes' }).click();
	await expect(asked).toHaveCount(1);
	await asked.first().getByRole('button', { name: 'No' }).click();
	await expect(asked).toHaveCount(0);

	await page.goBack();
	await expect(pictures(page).first()).toHaveAccessibleName('Seal, Page 1');
	await expect(page.getByRole('button', { name: 'Accept 1 suggestion' })).toBeVisible();
});

test('the pictures of all volumes are searched on the search page', async ({ page }, testInfo) => {
	await serveModel(page);
	await openPictures(page, (name) => testInfo.outputPath(name));
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await page.getByRole('radio', { name: 'Pictures' }).click();
	await expect(pictures(page)).toHaveCount(3);
	await expect(page.locator('[data-said]')).toHaveText('3 pictures in 1 volume');

	const field = page.getByRole('searchbox', { name: 'Search in all volumes' });
	await field.fill('a seal');
	await expect(page.getByText('Those that fit “a seal” best come first')).toBeVisible();
	// What is like one of them is another question than what is written.
	await pictures(page).last().getByRole('button', { name: 'Similar' }).click();
	await expect(page.getByText(/^Those most like the picture on page/)).toBeVisible();
	await expect(field).toHaveValue('');
	await page.getByRole('button', { name: 'Show in page order' }).click();
	await expect(page.getByText(/come first$/)).toHaveCount(0);

	// So is a picture of one's own, which is chosen in the field.
	await field.fill('a map');
	const chosen = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Search with a picture' }).click();
	await (await chosen).setFiles(scan('royal-letter'));
	await expect(page.getByText('Those most like your picture come first')).toBeVisible();
	await expect(field).toHaveValue('');

	await pictures(page).last().getByRole('link').click();
	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(page.getByRole('radio', { name: 'Pictures' })).toBeChecked();
	await expect(pictures(page)).toHaveCount(3);
	await page.getByRole('radio', { name: 'Words' }).click();
	await expect(pictures(page)).toHaveCount(0);
});
