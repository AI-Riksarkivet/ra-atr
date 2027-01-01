import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportPages, outlinePage, previewPage, type ExportOptions } from './export.ts';
import { readerPage } from './fixtures.ts';
import type { Page } from './page.ts';

const NOW = new Date('2027-01-01T10:00:00Z');
/** What is cut out says which place it is of. */
const cut: ExportOptions['cut'] = async (_, places) =>
	places.map(({ x, y }) => new Blob([`picture at ${x},${y}`]));

/** A page whose picture has a caption under it. */
function withCaption(name = 'A&B.jpg'): Page {
	const page = readerPage();
	const caption = { ...page.lines[0]!, id: 9, text: 'Kyrkan [1882]' };
	const group = { ...page.groups[0]!, id: 'group-9', name: 'Caption 9', blockClass: 'Caption' };
	return {
		...page,
		name,
		lines: [...page.lines, caption],
		groups: page.groups.toSpliced(3, 0, { ...group, lineIds: [9] }),
	};
}

async function saved(pages: Page[], options: Partial<ExportOptions>) {
	const file = await exportPages(pages, { format: 'md', name: 'Brev', now: NOW, cut, ...options });
	const isZip = strFromU8(file.bytes.slice(0, 2)) === 'PK';
	const parts = isZip ? unzipSync(file.bytes) : {};
	return {
		...file,
		files: Object.fromEntries(Object.entries(parts).map(([path, b]) => [path, strFromU8(b)])),
	};
}

describe('the pictures of a page in Markdown', () => {
	it('lie beside the text, which shows each where it stands', async () => {
		const { name, type, files } = await saved([withCaption()], {});
		expect([name, type]).toEqual(['A&B.zip', 'application/zip']);
		expect(Object.keys(files)).toEqual(['A&B.md', 'pictures/A&B-1.jpg']);
		expect(files['pictures/A&B-1.jpg']).toBe('picture at 100,900');
		expect(files['A&B.md']).toContain(
			'och Svåger\n\n![Kyrkan 1882](pictures/A%26B-1.jpg)\n\nKyrkan [1882]',
		);
	});

	it('of several pages have names of their own, for one file as for many', async () => {
		const pages = [withCaption('brev (1).jpg'), withCaption('brev (1).jpg')];
		const pictures = ['pictures/brev (1)-1.jpg', 'pictures/brev (1)-2-1.jpg'];
		const one = await saved(pages, { joined: true });
		expect(Object.keys(one.files)).toEqual(['Brev.md', ...pictures]);
		expect(one.files['Brev.md']).toContain('(pictures/brev%20%281%29-2-1.jpg)');
		const many = await saved(pages, {});
		expect(Object.keys(many.files)).toEqual(['brev (1).md', 'brev (1)-2.md', ...pictures]);
	});

	it('leave the file as it was where there are none, or none are asked for', async () => {
		const bare = { ...readerPage(), groups: readerPage().groups.toSpliced(2, 1) };
		expect((await saved([bare], {})).name).toBe('A&B.md');
		expect((await saved([withCaption()], { cut: undefined })).name).toBe('A&B.md');
		// The file was given its name before anybody knew.
		const packed = await saved([bare, bare], { joined: true, zip: true });
		expect([packed.name, Object.keys(packed.files)]).toEqual(['Brev.zip', ['Brev.md']]);
	});

	it('are left out where the scan cannot be had, and the text is there all the same', async () => {
		const { name, bytes } = await saved([withCaption()], { cut: async () => null });
		expect(name).toBe('A&B.md');
		expect(strFromU8(bytes)).not.toContain('![');
	});

	it('are named in the preview, too', () => {
		const shown = (pictures: boolean) =>
			previewPage(withCaption(), 'md', NOW, { joined: 'Brev', pictures });
		expect(shown(true)).toContain('![Kyrkan 1882](pictures/A%26B-1.jpg)');
		expect(shown(false)).not.toContain('![');
	});
});

describe('the pictures of a page in a file for Word', () => {
	it('lie in the file, and each is led to from where it stands', async () => {
		const pages = [withCaption('1.jpg'), withCaption('2.jpg')];
		const { name, files } = await saved(pages, { format: 'docx', joined: true });
		expect(name).toBe('Brev.docx');
		expect(files['word/media/picture1.jpeg']).toBe('picture at 100,900');
		expect(files['[Content_Types].xml']).toContain('Extension="jpeg" ContentType="image/jpeg"');
		const body = files['word/document.xml']!;
		const used = [...body.matchAll(/r:embed="(\w+)"/g)].map(([, id]) => id);
		const targets = used.map(
			(id) =>
				new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`).exec(
					files['word/_rels/document.xml.rels']!,
				)?.[1],
		);
		expect(targets).toEqual(['media/picture1.jpeg', 'media/picture2.jpeg']);
		expect(body).toContain('descr="Kyrkan [1882]"');
		expect(body.indexOf('och Svåger')).toBeLessThan(body.indexOf('r:embed'));
		expect(body.indexOf('r:embed')).toBeLessThan(body.indexOf('<w:t xml:space="preserve">Kyrkan'));
	});

	it('are as wide as on the page, and never higher than the paper', async () => {
		const sizeOf = async (page: Page) => {
			const { files } = await saved([page], { format: 'docx' });
			const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(files['word/document.xml']!)!;
			// In centimetres.
			return [Number(cx) / 360_000, Number(cy) / 360_000] as const;
		};
		// Half of the 17 cm between the margins, and a square.
		const [width, height] = await sizeOf(withCaption());
		expect(width).toBeCloseTo(8.5, 1);
		expect(height).toBeCloseTo(width, 5);
		const long = withCaption();
		long.groups[2] = { ...long.groups[2]!, rect: { x: 0, y: 0, w: 900, h: 2000 } };
		const [narrow, high] = await sizeOf(long);
		expect(high).toBeLessThan(20);
		expect(narrow / high).toBeCloseTo(0.45, 2);
	});

	it('stand above what was read in them', async () => {
		const page = withCaption();
		page.groups[2] = { ...page.groups[2]!, blockClass: 'Chart', lineIds: [3] };
		page.groups.splice(4, 1);
		const kinds = outlinePage(page, 'docx', { pictures: true });
		expect(kinds && 'parts' in kinds && kinds.parts.map(({ kind }) => kind)).toEqual([
			'heading',
			'text',
			'picture',
			'text',
			'text',
		]);
	});

	it('are not there where none are asked for', async () => {
		const { files } = await saved([withCaption()], { format: 'docx', cut: undefined });
		expect(files['word/document.xml']).not.toContain('<w:drawing>');
		expect(Object.keys(files).filter((path) => path.includes('media'))).toEqual([]);
	});
});

it('the other formats ask for no picture', async () => {
	const never: ExportOptions['cut'] = () => Promise.reject(new Error('asked'));
	const { name } = await saved([withCaption()], { format: 'txt', cut: never });
	expect(name).toBe('A&B.txt');
});
