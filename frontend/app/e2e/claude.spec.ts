import type { Page, Route } from '@playwright/test';
import { expect, lines, openFiles, scan, test } from './fixtures.ts';

const ANTHROPIC = 'https://api.anthropic.com';
const MODEL = 'claude-opus-5-6';
const KEY = 'a-key-for-the-test';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

const REGIONS = [
	{ category: 'Text', bbox: [200, 100, 900, 200], lines: ['Monmouth den 29/1 1882.'] },
	{ category: 'Text', bbox: [100, 250, 900, 800], lines: ['Kära Broder', 'Oluf Pehrsson'] },
];

test.use({ mayAsk: [ANTHROPIC] });

/** Stands in for Anthropic, which no test ever reaches: it knows one key, and reads the same on every page. */
async function standIn(page: Page): Promise<{ words: string; key: string | undefined }[]> {
	const asked: { words: string; key: string | undefined }[] = [];
	await page.context().route(`${ANTHROPIC}/**`, async (route: Route) => {
		const request = route.request();
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
		const { authorization, 'x-api-key': plain } = request.headers();
		const key = plain ?? authorization?.replace('Bearer ', '');
		if (key !== KEY) {
			const error = { type: 'authentication_error', message: 'invalid key' };
			return route.fulfill({ status: 401, headers: CORS, json: { type: 'error', error } });
		}
		if (request.method() === 'GET')
			return route.fulfill({ headers: CORS, json: { id: MODEL, type: 'model' } });
		asked.push({ words: request.postDataJSON().messages[0].content[1].text, key });
		return route.fulfill({ headers: CORS, contentType: 'text/event-stream', body: answer() });
	});
	return asked;
}

function answer(): string {
	const usage = { input_tokens: 5000, output_tokens: 1 };
	const message = {
		id: 'msg',
		type: 'message',
		role: 'assistant',
		model: MODEL,
		content: [],
		usage,
	};
	const text = JSON.stringify({ regions: REGIONS });
	return [
		{ type: 'message_start', message },
		{ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
		{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
		{ type: 'content_block_stop', index: 0 },
		{
			type: 'message_delta',
			delta: { stop_reason: 'end_turn', stop_sequence: null },
			usage: { output_tokens: 1500 },
		},
		{ type: 'message_stop' },
	]
		.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
		.join('');
}

const dialog = (page: Page) => page.getByRole('dialog');

async function openClaude(page: Page): Promise<void> {
	await page.locator('[data-engine]').click();
	await dialog(page).getByRole('tab', { name: 'With Claude' }).click();
}

async function give(page: Page, key: string): Promise<void> {
	await dialog(page).getByLabel('API key').fill(key);
	await dialog(page).getByRole('button', { name: 'Read with Claude' }).click();
}

test('Claude reads with a key of one’s own, and it is said first where the page goes and what it costs', async ({
	page,
}) => {
	const asked = await standIn(page);
	await openFiles(page, scan('letter-1882'));
	await openClaude(page);
	await expect(dialog(page)).toContainText('leaves this computer, straight to Anthropic');
	await expect(dialog(page)).toContainText('5 US cents');

	await give(page, 'another');
	await expect(dialog(page)).toContainText('Anthropic does not accept the API key');
	await give(page, KEY);
	await expect(dialog(page).locator('[data-connected=claude]')).toContainText('No page read yet');
	expect(asked).toHaveLength(0);

	await page.keyboard.press('Escape');
	await page
		.getByRole('toolbar', { name: 'Tools' })
		.getByRole('button', { name: 'Read the page' })
		.click();
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
	expect(asked).toHaveLength(1);
	expect(asked[0]!.words).toContain('letter by letter');

	await openClaude(page);
	await expect(dialog(page).locator('[data-spent]')).toContainText('1 page read on this visit');
	await expect(dialog(page).locator('[data-spent]')).toContainText('$0.05');
});

test('the key is kept for this window only, and is forgotten when Claude is disconnected', async ({
	page,
}) => {
	await standIn(page);
	await openFiles(page, scan('letter-1882'));
	await openClaude(page);
	await give(page, KEY);
	const connected = dialog(page).locator('[data-connected=claude]');
	await expect(connected).toBeVisible();
	const kept = () =>
		page.evaluate((key) => {
			const has = (all: Storage) => Object.values({ ...all }).some((value) => value.includes(key));
			return { always: has(localStorage), thisVisit: has(sessionStorage) };
		}, KEY);
	expect(await kept()).toEqual({ always: false, thisVisit: true });

	await page.reload();
	await openClaude(page);
	await expect(connected).toBeVisible();
	await connected.getByRole('button', { name: 'Disconnect' }).click();
	expect(await kept()).toEqual({ always: false, thisVisit: false });
	await expect(connected).toBeHidden();
});

test('Anthropic’s library is loaded once somebody connects, and not before', async ({ page }) => {
	const scripts: Promise<string>[] = [];
	page.on('response', (response) => {
		if (response.request().resourceType() === 'script')
			scripts.push(response.text().catch(() => ''));
	});
	const loaded = async () =>
		(await Promise.all(scripts)).some((script) =>
			script.includes('anthropic-dangerous-direct-browser-access'),
		);
	await standIn(page);
	await openFiles(page, scan('letter-1882'));
	await openClaude(page);
	await expect(dialog(page).getByLabel('API key')).toBeVisible();
	expect(await loaded()).toBe(false);

	await give(page, KEY);
	await expect(dialog(page).locator('[data-connected=claude]')).toBeVisible();
	expect(await loaded()).toBe(true);
});

test('to look at another tab does not choose it, and the small models are listed', async ({
	page,
}) => {
	await page.goto('/');
	await page.locator('[data-engine]').click();
	const now = dialog(page).locator('[data-selected-now]');
	await expect(now).toHaveCount(0);
	await dialog(page).getByRole('tab', { name: 'With Claude' }).click();
	await expect(now).toHaveText('Selected now: Swemotron-HTR, on this computer');
	await dialog(page).getByRole('tab', { name: 'On this computer' }).click();
	await expect(now).toHaveCount(0);
	await expect(dialog(page).locator('[data-small-model=tags]')).toContainText('126 MB');
	await expect(dialog(page).locator('[data-small-model=meaning]')).toContainText('135 MB');
});
