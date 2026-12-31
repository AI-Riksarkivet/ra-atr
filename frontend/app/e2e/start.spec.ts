import { copyFile, readFile } from 'node:fs/promises';
import { zip } from '../src/lib/library/zip.ts';
import {
	expect,
	lines,
	openExample,
	openFiles,
	pictureIsThere,
	saveAs,
	scan,
	test,
} from './fixtures.ts';

test('a picture of one’s own is shown at once, and stands on the start page at the next visit', async ({
	page,
}) => {
	await openFiles(page, scan('letter-1882'));
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('letter-1882.jpg, Page 1');
	await pictureIsThere(page);

	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Latest volumes' })).toBeVisible();
	await page.getByRole('link', { name: 'Go on' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('letter-1882.jpg, Page 1');
	await pictureIsThere(page);
});

test('the start page is at the lion, and the volumes have a page of their own', async ({
	page,
}) => {
	const start = page.getByRole('link', { name: 'RA-ATR, to the start page' });
	const volumes = page.getByRole('link', { name: 'Volumes', exact: true });
	await page.goto('/');
	await expect(start).toHaveAttribute('aria-current', 'page');
	await expect(volumes).not.toHaveAttribute('aria-current');

	await volumes.click();
	await expect(volumes).toHaveAttribute('aria-current', 'page');
	await expect(start).not.toHaveAttribute('aria-current');
	await expect(page.getByRole('heading', { name: /^Your volumes/ })).toBeVisible();
	// Two of the scans are cut in two, and pages are numbered by their scans.
	await expect(page.getByRole('article')).toContainText(/8 pages.*6 scans/s);
	await page.getByRole('link', { name: 'Examples', exact: true }).click();
	await expect(volumes).toHaveAttribute('aria-current', 'true');

	await volumes.click();
	await page.getByRole('link', { name: 'Open more' }).click();
	await expect(page.getByRole('button', { name: 'Choose files' })).toBeVisible();
});

test('a volume that is removed leaves the person among the others', async ({ page }) => {
	await openFiles(page, scan('letter-1882'));
	await page.locator('[data-volume-menu]').click();
	await page.getByRole('menuitem', { name: /^Remove/ }).click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: /^Remove/ })
		.click();
	await expect(page).toHaveURL(/\/volumes$/);
	await expect(page.getByRole('article')).toHaveCount(1);
});

test('a long name gives way to what stands beside it in the top bar', async ({
	page,
}, testInfo) => {
	await page.setViewportSize({ width: 1024, height: 700 });
	const long = testInfo.outputPath(
		'Diplomatarium, the main index of charters, nr 20000, 1423-01-07 (original).jpg',
	);
	await copyFile(scan('letter-1882'), long);
	await openFiles(page, long, scan('royal-letter'));
	await page.goto(`${page.url()}&page=1`);
	const trail = page.locator('[data-trail]');
	await expect(trail).toContainText('Page 1');
	const [parts, name, model] = await Promise.all(
		[page.locator('[data-parts]'), trail, page.locator('header [data-engine]')].map((part) =>
			part.boundingBox(),
		),
	);
	expect(name!.x).toBeGreaterThanOrEqual(parts!.x + parts!.width);
	expect(name!.x + name!.width).toBeLessThanOrEqual(model!.x);
});

test('several pictures are one volume, in the order of their names', async ({ page }) => {
	await openFiles(page, scan('royal-letter'), scan('letter-1882'), scan('norwegian-letter'));
	await expect(
		page.getByRole('list', { name: 'The volume’s pages' }).getByRole('listitem'),
	).toHaveText([/letter-1882/, /norwegian-letter/, /royal-letter/]);
});

test('a ZIP opens as the folder that it holds, each picture with its transcription', async ({
	page,
}) => {
	const picture = new Blob([await readFile(scan('letter-1882'))]);
	const text = (n: number) => new Blob([`The text of page ${n}`]);
	const file = await zip([
		{ name: '1234/Letters/mets.xml', data: new Blob(['<mets/>']), shrinks: true },
		// As they are, and made smaller: a program may write either.
		{ name: '1234/Letters/0001.jpg', data: picture },
		{ name: '1234/Letters/0002.jpg', data: picture, shrinks: true },
		{ name: '1234/Letters/page/0001.txt', data: text(1), shrinks: true },
		{ name: '1234/Letters/page/0002.txt', data: text(2), shrinks: true },
	]);
	await page.goto('/');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose files' }).click();
	await (
		await chooser
	).setFiles({
		name: 'export_job_1.zip',
		mimeType: 'application/zip',
		buffer: Buffer.from(await file.arrayBuffer()),
	});
	await page.waitForURL('**/viewer?*');
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Letters');
	// Whoever leaves before that is asked.
	await expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
	const address = page.url();
	for (const n of [1, 2]) {
		await page.goto(`${address}&page=${n}`);
		await expect(lines(page)).toHaveText([new RegExp(`The text of page ${n}`)]);
		await pictureIsThere(page);
	}
});

test('a list beside the pictures says what they are: on the page, in the gallery and in a file', async ({
	page,
}) => {
	const picture = await readFile(scan('letter-1882'));
	const jpeg = (name: string) => ({ name, mimeType: 'image/jpeg', buffer: picture });
	const csv = (name: string, text: string) => ({
		name,
		mimeType: 'text/csv',
		buffer: Buffer.from(text, 'latin1'),
	});
	await page.goto('/');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose files' }).click();
	await (
		await chooser
	).setFiles([
		jpeg('0001.jpg'),
		jpeg('0002.jpg'),
		csv('lista.csv', 'Filnamn;Titel;Datum;Signum\r\n0002;Brev från <b>Växjö</b>;mars 1882;A:1\r\n'),
		csv('priser.csv', 'Mjöl;12\r\n'),
		{ name: '0002.txt', mimeType: 'text/plain', buffer: Buffer.from('Elskade Syster') },
	]);
	await page.waitForURL('**/viewer?*');
	await expect(page.getByText('Described in lista.csv: 1 of 2 pages')).toBeVisible();
	await expect(page.getByText('priser.csv was left out')).toBeVisible();
	await expect(page.getByRole('main').getByText('Brev från <b>Växjö</b>')).toBeVisible();

	// It is kept, and so it is there when the page is loaded anew.
	await page.goto(`${page.url()}&page=2`);
	await pictureIsThere(page);
	await page.locator('[data-about]').click();
	const about = page.locator('[data-details]');
	await expect(about).toContainText('Brev från <b>Växjö</b>');
	await expect(about).toContainText('mars 1882');
	await expect(about).toContainText('A:1');
	await page.keyboard.press('Escape');
	const { content } = await saveAs(page, 'PAGE XML');
	expect(content.toString()).toContain('name="title" value="Brev från &lt;b&gt;Växjö&lt;/b&gt;"');

	// One that comes later is dropped on the open volume, and takes the place of the first.
	await page.evaluate(() => {
		// WebKit would look on the disk for a file that a script has made.
		Reflect.deleteProperty(DataTransferItem.prototype, 'webkitGetAsEntry');
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(new File(['Fil;Titel\n0002;Kvitto'], 'ny.csv', { type: 'text/csv' }));
		for (const kind of ['dragenter', 'dragover', 'drop'])
			document
				.querySelector('main')!
				.dispatchEvent(new DragEvent(kind, { dataTransfer, bubbles: true, cancelable: true }));
	});
	await expect(page.getByText('Described in ny.csv: 1 of 2 pages')).toBeVisible();
	await page.locator('[data-about]').click();
	await expect(about).toContainText('Kvitto');
	await expect(about).not.toContainText('mars 1882');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
	await page.locator('[data-about]').click();
	await expect(about).toContainText('mars 1882');
});

test('a file that is no picture is refused by its name, and nothing is opened', async ({
	page,
}) => {
	await page.goto('/');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose files' }).click();
	await (
		await chooser
	).setFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') });
	await expect(page.getByRole('main').getByRole('status')).toContainText(
		'broken.jpg could not be opened',
	);
	await expect(page.getByRole('heading', { name: 'What do you want to read?' })).toBeVisible();
});

test('an example whose text could not be fetched at once is fetched again', async ({ page }) => {
	let isFirst = true;
	await page.route('**/examples/letter-1882.json', (route) => {
		if (!isFirst) return route.continue();
		isFirst = false;
		return route.abort();
	});
	await openExample(page, 1);
});

test('the start page shows what the app does, and moves only for whoever wants it', async ({
	page,
}) => {
	const moving = () =>
		page.evaluate(
			() =>
				document
					.getAnimations()
					.filter(({ effect }) =>
						(effect as KeyframeEffect).target?.closest(
							'[data-lion], [data-read-line], [data-rise]',
						),
					).length,
		);
	await page.goto('/');
	await expect(page.locator('[data-arriving]')).toBeVisible();
	expect(await moving()).toBeGreaterThan(0);
	await expect(
		page.getByRole('img', { name: 'A handwritten line of a moving certificate from 1773' }),
	).toBeVisible();
	// What was read, and the names in it.
	const line = page.locator('[data-read-line]');
	await expect(line).toContainText(/Philipstad\s*Place\s*d\. 25\.\s*Martii\s*1773\.\s*Date/);

	// It is there already when somebody comes back.
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await expect(page.locator('[data-start]')).toHaveCount(0);
	await page.getByRole('link', { name: 'RA-ATR, to the start page' }).click();
	await expect(page.locator('[data-start]')).toBeVisible();
	await expect(page.locator('[data-arriving]')).toHaveCount(0);

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.reload();
	await expect(page.locator('[data-arriving]')).toBeVisible();
	expect(await moving()).toBe(0);
	// The letter behind it stands still, too.
	expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('the app opens by the name of its file, as a static Space opens it', async ({ page }) => {
	await page.goto('/index.html?volume=examples');
	await expect(page.getByRole('link', { name: 'RA-ATR, to the start page' })).toBeVisible();
	await expect(page).toHaveURL(/\/\?volume=examples$/);
});

test('the browser refuses a script that is not the app’s own', async ({ context }) => {
	// Not the test's own page: there, what the browser says of it would count as a fault of the app.
	const page = await context.newPage();
	await page.goto('/');
	const isRefused = page.evaluate(
		() =>
			new Promise((resolve) => {
				document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective));
				const script = document.createElement('script');
				script.src = 'data:text/javascript,document.title="got in"';
				document.head.append(script);
			}),
	);
	expect(await isRefused).toBe('script-src-elem');
});

test('the licences of what the app is made of are in the settings menu', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Settings' }).click();
	const opened = page.waitForEvent('popup');
	await page.getByRole('menuitem', { name: /^Licences/ }).click();
	await expect((await opened).locator('body')).toContainText('Svelte Contributors');
});
