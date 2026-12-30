import { expect, openFiles, pictureIsThere, scan, test } from './fixtures.ts';

/** The names of all that the browser keeps for the app's site. */
const kept = async () => {
	const root = await navigator.storage.getDirectory();
	const files = await Array.fromAsync(
		(root as unknown as { keys(): AsyncIterable<string> }).keys(),
	);
	const databases = (await indexedDB.databases()).map(({ name }) => name);
	return [
		...files,
		...databases,
		...(await caches.keys()),
		...Object.keys(localStorage),
		...Object.keys(sessionStorage),
	].filter((name) => !name?.startsWith('sveltekit:'));
};

test('everything that is kept is named with its size, and goes at one press, in every window', async ({
	page,
	context,
}) => {
	await openFiles(page, scan('letter-1882'));
	await pictureIsThere(page);
	// What a download of a model leaves.
	await page.evaluate(async () => {
		const root = await navigator.storage.getDirectory();
		await root.getDirectoryHandle('htr-packs', { create: true });
		await (await caches.open('htr-models')).put('/x', new Response('x'));
	});
	const other = await context.newPage();
	await other.goto('/volumes');
	await expect(other.getByRole('button', { name: 'Settings' })).toBeVisible();

	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('menuitem', { name: 'Kept on this computer' }).click();
	const here = page.getByRole('dialog', { name: 'Kept on this computer' });
	await expect(here.getByRole('listitem').filter({ hasText: 'letter-1882' })).toContainText('MB');
	await here.getByRole('button', { name: 'Remove everything' }).click();
	const asked = page.getByRole('alertdialog');
	await asked.getByRole('button', { name: 'Cancel' }).click();
	await expect(here).toBeVisible();
	await here.getByRole('button', { name: 'Remove everything' }).click();
	await asked.getByRole('button', { name: 'Remove everything' }).click();

	for (const window of [page, other])
		await expect(window.getByText('Everything is removed')).toBeVisible();
	expect(await page.evaluate(kept)).toEqual([]);

	await other.close();
	await page.getByRole('link', { name: 'Open the app again' }).click();
	await page.getByRole('link', { name: 'Volumes', exact: true }).click();
	await expect(page.getByRole('article')).toHaveCount(1);
	await expect(page.getByRole('article')).toContainText('Examples');
});
