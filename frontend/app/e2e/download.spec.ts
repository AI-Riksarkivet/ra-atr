import { expect, test } from './fixtures.ts';

/** Of every file of the model: two parts, of which the second is short. */
const SIZE = 33 * 2 ** 20;
const SECOND = 32 * 2 ** 20;

test('the download of a model goes on where it was cut off, after the app was closed too', async ({
	page,
	context,
}) => {
	/** The parts of the first file that were asked for, by where they begin. */
	let asked: number[] = [];
	await context.route('https://huggingface.co/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url()).pathname;
		const headers = {
			'access-control-allow-origin': '*',
			'access-control-allow-headers': '*',
			'access-control-expose-headers': '*',
			'accept-ranges': 'bytes',
			etag: '"1"',
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ headers });
		if (url.endsWith('.json')) return route.fulfill({ headers, json: {} });
		if (request.method() === 'HEAD')
			return route.fulfill({ headers: { ...headers, 'content-length': `${SIZE}` } });
		const from = Number(/^bytes=(\d+)-/.exec((await request.headerValue('range')) ?? '')?.[1]);
		const isFirst = url.endsWith('/vision_encoder.onnx');
		if (isFirst) asked.push(from);
		// Of that one the second part comes, and nothing else does.
		if (isFirst && from === SECOND)
			return route.fulfill({ status: 206, headers, body: Buffer.alloc(SIZE - SECOND) });
		setTimeout(() => void route.abort().catch(() => {}), 1500);
	});

	const download = async () => {
		await page.goto('/');
		await page.locator('[data-engine]').click();
		const choice = page.getByRole('dialog');
		await choice.getByRole('button', { name: /^Download/ }).click();
	};
	await download();
	// The app tries again by itself.
	await expect.poll(() => asked, { timeout: 30_000 }).toEqual([0, SECOND, 0]);

	asked = [];
	// Not another place in the app: it would be left while it is still fetching its parts, which Firefox calls a fault.
	await page.goto('about:blank');
	await download();
	await expect.poll(() => asked).toEqual([0]);
});
