/** Which picture each row of a list is about. */
import { describe, expect, it } from 'vitest';
import type { AnyFile } from '#lib/disk-file.ts';
import { whatPicturesAre } from './picture-lists.ts';

const file = (path: string, text = ''): [AnyFile, string] => [
	new File([text], path.split('/').at(-1)!),
	path,
];

/** What is said of each picture, by its path; and the lists that are of none. */
async function said(lists: [AnyFile, string][], ...pictures: string[]) {
	const all = pictures.map((path) => file(path));
	const paths = new Map([...lists, ...all]);
	const { abouts, others } = await whatPicturesAre(
		lists.map(([file]) => file),
		all.map(([file]) => file),
		paths,
	);
	return {
		titles: all.map(([file]) => abouts.get(file)?.title),
		others: others.map(({ name }) => name),
	};
}

describe('a row of a list', () => {
	it('is about the picture of that name, with or without its ending', async () => {
		const list = file('Brev/lista.csv', 'fil,titel\n1.JPG,Ett\n2,Två\nbok.pdf,Tre\n9.jpg,Nio');
		expect(await said([list], 'Brev/1.jpg', 'Brev/2.tif', 'Brev/bok.pdf', 'Brev/4.jpg')).toEqual({
			titles: ['Ett', 'Två', 'Tre', undefined],
			others: [],
		});
	});

	it('is about the one with its own ending where another is called so, too', async () => {
		const list = file('lista.csv', 'fil,titel\n1.tif,Mästerbild');
		expect((await said([list], '1.jpg', '1.tif')).titles).toEqual([undefined, 'Mästerbild']);
	});

	it('is about the one that lies nearest, or in the folder that it names', async () => {
		const near = file('Bok/a/lista.csv', 'fil,titel\n1.jpg,Ett');
		const named = file('Bok/lista.csv', 'fil,titel\nb\\2.jpg,Två');
		const pictures = ['Bok/a/1.jpg', 'Bok/b/1.jpg', 'Bok/a/2.jpg', 'Bok/b/2.jpg'];
		expect(await said([near, named], ...pictures)).toEqual({
			titles: ['Ett', undefined, undefined, 'Två'],
			others: [],
		});
	});

	it('is about none where it could be either of two in different folders', async () => {
		const list = file('Bok/lista.csv', 'fil,titel\n1.jpg,Ett\n2.jpg,Två');
		expect((await said([list], 'Bok/a/1.jpg', 'Bok/b/1.jpg', 'Bok/a/2.jpg')).titles).toEqual([
			undefined,
			undefined,
			'Två',
		]);
	});

	it('does not take the place of the first that says something of the picture', async () => {
		const list = file('lista.csv', 'fil,titel\n1.jpg,Ett\n1.jpg,Annat');
		expect((await said([list], '1.jpg')).titles).toEqual(['Ett']);
	});
});

it('names the files that are no such list, or are of other pictures', async () => {
	const lists = [
		file('priser.csv', 'Mjöl,12'),
		file('annan.csv', 'fil,titel\n77.jpg,Annan'),
		file('lista.json', '[{"file": "1.jpg", "title": "Ett"}]'),
	];
	expect(await said(lists, '1.jpg')).toEqual({
		titles: ['Ett'],
		others: ['priser.csv', 'annan.csv'],
	});
});

it('does not read a file that is larger than any such list', async () => {
	const large = new File(['fil,titel\n1.jpg,Ett'], 'lista.csv');
	Object.defineProperty(large, 'size', { value: 2 ** 25 });
	expect((await said([[large, 'lista.csv']], '1.jpg')).others).toEqual(['lista.csv']);
});
