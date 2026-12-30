import type { Page } from '@playwright/test';
import { expect, lines, openExample, pictureIsThere, test } from './fixtures.ts';

/**
 * What a person cannot reach: a control that lies outside the window or under something else, and a part that scrolls
 * sideways by a few pixels, which nobody wants to scroll and whose scroll bar lies over what is in it.
 */
const outOfReach = (page: Page): Promise<string[]> =>
	page.evaluate(() => {
		const faults: string[] = [];
		const nameOf = (part: Element) =>
			`${part.tagName.toLowerCase()} "${(part.getAttribute('aria-label') ?? part.textContent ?? '').trim().slice(0, 40)}"`;
		const scrolls = (part: Element) =>
			/auto|scroll/.test(getComputedStyle(part).overflow) &&
			(part.scrollHeight > part.clientHeight || part.scrollWidth > part.clientWidth);
		const isIn = (x: number, y: number, box: DOMRect) =>
			x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

		for (const part of [document.documentElement, ...document.querySelectorAll('body *')]) {
			const over = part.scrollWidth - part.clientWidth;
			const isScroller = part === document.documentElement || scrolls(part);
			if (isScroller && over > 0 && over < 24) faults.push(`${nameOf(part)} scrolls by ${over} px`);
		}
		// The first link comes out from under the header when the keyboard reaches it.
		const controls = 'button, a[href]:not([href="#main-content"]), input, [role=switch]';
		for (const part of document.querySelectorAll(controls)) {
			if (!part.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
			const box = part.getBoundingClientRect();
			// It is there for screen readers, and something else is pressed in its place.
			if (box.width < 5 || box.height < 5) continue;
			const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
			let around = part.parentElement;
			while (around && (!scrolls(around) || isIn(x, y, around.getBoundingClientRect())))
				around = around.parentElement;
			if (around) continue;
			const there = document.elementFromPoint(x, y);
			if (!there || !(part.contains(there) || there.contains(part) || there.closest('label')))
				faults.push(`${nameOf(part)} lies under ${there ? nameOf(there) : 'nothing'}`);
		}
		return faults;
	});

const SCREENS = {
	'the start page': async (page: Page) => {
		await page.goto('/');
		await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
	},
	'the volumes': async (page: Page) => {
		await page.goto('/volumes');
		await expect(page.getByRole('article').first()).toBeVisible();
	},
	'the gallery': async (page: Page) => {
		await page.goto('/viewer?volume=examples');
		await expect(page.getByRole('article').first()).toBeVisible();
	},
	'a page': async (page: Page) => {
		await page.goto('/viewer?volume=examples&page=2');
		await expect(page.locator('[data-line]').first()).toBeVisible();
		await pictureIsThere(page);
	},
};

/** Half of a screen, a small laptop, and a large screen. */
const SIZES = [
	{ width: 960, height: 1040 },
	{ width: 1366, height: 768 },
	{ width: 1920, height: 1080 },
];

for (const [screen, open] of Object.entries(SCREENS))
	for (const language of ['en', 'sv'])
		test(`everything on ${screen} can be reached in windows of all sizes (${language})`, async ({
			page,
		}) => {
			await page.addInitScript((kept) => {
				localStorage.setItem('ra-atr-locale', kept);
			}, language);
			await open(page);
			for (const size of SIZES) {
				await page.setViewportSize(size);
				await expect.poll(() => outOfReach(page), `in ${size.width} × ${size.height}`).toEqual([]);
			}
		});

test('no line of a region is cut off when the text is made narrow and wide again', async ({
	page,
}) => {
	await openExample(page, 2);
	const divider = page.getByRole('separator', { name: 'Width of the text' });
	/** How far the last line of each region is above the region's end: less than nothing where it is cut off. */
	const ends = () =>
		page.evaluate(() =>
			[...document.querySelectorAll('[role=treeitem][aria-level="1"]')].flatMap((region) => {
				const last = [...region.querySelectorAll('[data-line]')].at(-1);
				if (!last) return [];
				const [whole, line] = [region.getBoundingClientRect(), last.getBoundingClientRect()];
				return [Math.round(whole.bottom - line.bottom)];
			}),
		);
	const before = await ends();
	const width = async () => (await lines(page).first().boundingBox())!.width;
	const first = await width();
	await divider.focus();
	await page.keyboard.press('End');
	await expect.poll(width).not.toBe(first);
	await expect.poll(ends).toEqual(before);
	await page.keyboard.press('Home');
	await expect.poll(ends).toEqual(before);
});
