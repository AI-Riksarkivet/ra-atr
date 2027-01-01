import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ModelServer } from './model-server.ts';

export { expect };

/** A scan that comes with the app: here it is opened as a picture of the person's own. */
export const scan = (name: string): string =>
	fileURLToPath(new URL(`../static/examples/${name}.jpg`, import.meta.url));

/** What a browser writes by itself of an answer that did not come. The app says it in its own words. */
const OF_THE_NETWORK = /Failed to load resource|Cross-Origin Request Blocked/;
/**
 * What is written where a page is left while something is still loading: in WebKit by the runtime of the small models, in
 * Firefox by Playwright's own part of it, or by that runtime when its worker is ended. If a file is not to be had at all, the answer from the server is a fault by itself.
 */
const LEFT_WHILE_LOADING =
	/^(\[JavaScript Error: "(NS_BINDING_ABORTED: "|InvalidStateError: .*The worker is shutting down)|wasm streaming compile failed: TypeError: Load failed|falling back to ArrayBuffer instantiation|failed to asynchronously prepare wasm: NetworkError|Aborted\(NetworkError)/;

/**
 * In every test the browser finds no fault in the app, the window does not scroll, and the app asks nobody but its own
 * site, this computer, and Hugging Face for its models.
 */
export const test = base.extend<{
	server: ModelServer;
	mayAsk: string[];
	started: ModelServer[];
}>({
	/** Whom else a test lets the app ask. */
	mayAsk: [[], { option: true }],
	/** The servers of a test. They stop after its page is done: the app may still be asking one of them something. */
	// oxlint-disable-next-line no-empty-pattern -- Playwright wants the first argument to be taken apart
	started: async ({}, use) => {
		const servers: ModelServer[] = [];
		await use(servers);
		for (const server of servers) await server.stop();
	},
	// WebKit keeps no files in a window that forgets everything when it is closed. A person's own does not forget.
	context: async ({ context, playwright, browserName }, use) => {
		if (browserName !== 'webkit') return use(context);
		const own = await playwright.webkit.launchPersistentContext('');
		await use(own);
		await own.close();
	},
	page: async ({ page, baseURL, mayAsk, started: _ }, use) => {
		const own = new URL(baseURL!).origin;
		const faults: string[] = [];
		page.on('pageerror', (error) => faults.push(error.stack ?? String(error)));
		page.on('console', (message) => {
			const text = message.text();
			const isNoise = OF_THE_NETWORK.test(text) || LEFT_WHILE_LOADING.test(text);
			if (message.type() === 'error' && !isNoise) faults.push(text);
		});
		page.on('request', (request) => {
			const { protocol, origin, hostname } = new URL(request.url());
			const known = [own, 'https://huggingface.co', ...mayAsk];
			const isKnown = known.includes(origin) || hostname === '127.0.0.1';
			if (protocol.startsWith('http') && !isKnown) {
				faults.push(`Asked for ${request.url()}`);
			}
			// What its parts ask for a private Space refuses (src/lib/private-space.ts).
			if (request.url().includes('/workers/chunks/'))
				faults.push(`A worker is in more than one file: ${request.url()}`);
		});
		page.on('response', (response) => {
			if (response.status() >= 400 && new URL(response.url()).origin === own) {
				faults.push(`${response.status()} for ${response.url()}`);
			}
		});
		// The app's own small models, which look at a scan before it is read, lie there. A test does without the network.
		await page.context().route('https://huggingface.co/**', (route) => route.abort());
		await use(page);
		// The parts of the app scroll, each by itself, and never the window with all of them.
		const beyond = page.isClosed()
			? 0
			: await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
		expect(beyond, 'how far the window can be scrolled').toBeLessThanOrEqual(0);
		expect(faults, 'faults on the way').toEqual([]);
	},
	server: async ({ baseURL, started }, use) => {
		const server = await new ModelServer(new URL(baseURL!).origin).start();
		started.push(server);
		await use(server);
	},
});

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** What the letter's text is as it comes with the app: the example's first page. */
export const theLetter = async (): Promise<{
	imageSize: { width: number; height: number };
	lines: { id: number; text: string; words: { text: string; bbox: Box }[] }[];
	groups: { rect: Box }[];
}> =>
	JSON.parse(
		await readFile(new URL('../static/examples/letter-1882.json', import.meta.url), 'utf8'),
	);

/** The lines of the open page's text, in their order. */
export const lines = (page: Page): Locator =>
	page.getByRole('tree', { name: 'What was read' }).locator('[data-line]');

/** The line that is chosen: the page shows it, and the keys work on it. */
export const chosenLine = (page: Page): Locator =>
	page.getByRole('tree', { name: 'What was read' }).locator('[role=treeitem][aria-selected=true]');

/** The numbers of the regions, which stand over the page beside what they are about. */
export const numbers = (page: Page): Locator =>
	page.getByTestId('block-chips').locator('[data-block]');

/** The page's picture is on the screen, in its place. */
export async function pictureIsThere(page: Page): Promise<void> {
	const stage = page.getByTestId('image-stage');
	await expect(stage).toHaveAttribute('data-drawn', /\d/);
	await expect(stage).toHaveAttribute('aria-busy', 'false');
}

/** Opens a page of the examples, which have been read already: `3`, or `2-right` for the right half of an opening. */
export async function openExample(page: Page, number: number | string): Promise<void> {
	await page.goto(`/viewer?volume=examples&page=${number}`);
	await expect(lines(page).first()).toBeVisible();
	await pictureIsThere(page);
}

/** Opens files of the person's own from the start page: one picture by itself is shown at once. */
export async function openFiles(page: Page, ...paths: string[]): Promise<void> {
	await page.goto('/');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose files' }).click();
	await (await chooser).setFiles(paths);
	// Who does something else before it is there is left where they are, and told when it is.
	await page.waitForURL('**/viewer?*');
}

/** Lets pages be read by the model of a server. */
export async function connect(page: Page, server: ModelServer): Promise<void> {
	await page.getByRole('button', { name: /^Reads on/ }).click();
	const dialog = page.getByRole('dialog', { name: 'Read with' });
	await dialog.getByRole('tab', { name: 'On a server' }).click();
	const own = dialog.getByRole('region', { name: 'Read pages' });
	await own.getByRole('textbox', { name: 'Address' }).fill(server.address);
	await own.getByRole('button', { name: 'Connect', exact: true }).click();
	await expect(own.getByRole('button', { name: 'Disconnect' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
}

/** Saves the open page as a file in the format that is called so in the export window, and gives its name and content. */
export async function saveAs(
	page: Page,
	format: string,
): Promise<{ name: string; content: Buffer }> {
	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });
	await dialog.getByRole('group', { name: 'Format' }).getByText(format).click();
	const download = page.waitForEvent('download');
	await dialog.getByRole('button', { name: 'Save the file' }).click();
	const file = await download;
	return { name: file.suggestedFilename(), content: await readFile(await file.path()) };
}

/** One of the choices in a list with ticks, by the names in the app: the list is open afterwards. */
export async function openMany(page: Page, menu: string, value: string): Promise<Locator> {
	const choice = page.locator(`[data-choices] [data-choice="${value}"]`);
	if (!(await choice.isVisible())) await page.locator(`[data-many="${menu}"]:visible`).click();
	await expect(choice).toBeVisible();
	return choice;
}

/** Ticks one of the choices in such a list, or takes the tick away, and closes the list. */
export async function turn(page: Page, menu: string, value: string): Promise<void> {
	await (await openMany(page, menu, value)).click();
	await page.keyboard.press('Escape');
	await expect(page.locator('[data-choices]')).toHaveCount(0);
}
