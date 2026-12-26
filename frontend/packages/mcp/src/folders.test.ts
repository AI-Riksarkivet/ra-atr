import { mkdir, mkdtemp, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { arrivalsIn, fileIn, picturesIn } from './folders.ts';

let home: string;
let scans: string;

beforeAll(async () => {
	home = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
	scans = join(home, 'scans');
	await mkdir(join(scans, '1688'), { recursive: true });
	await mkdir(join(home, 'scans of others'));
	await Promise.all([
		...['10.jpg', '9.jpg', '1688/a.PNG', 'notes.txt'].map((name) =>
			writeFile(join(scans, name), name),
		),
		writeFile(join(home, 'secret.jpg'), 'secret'),
		writeFile(join(home, 'scans of others', 'theirs.jpg'), 'theirs'),
	]);
	await symlink(join(home, 'secret.jpg'), join(scans, 'link.jpg'));
});
afterAll(() => rm(home, { recursive: true }));

describe('a file of the folders', () => {
	it('is found by its name in a folder, and by its whole path', async () => {
		expect(await (await fileIn([scans], '9.jpg'))?.text()).toBe('9.jpg');
		expect(await (await fileIn([scans], '1688/a.PNG'))?.text()).toBe('1688/a.PNG');
		expect(await (await fileIn([scans], join(scans, '10.jpg')))?.text()).toBe('10.jpg');
	});

	it('is found in the second folder where the first has none', async () => {
		const folders = [join(scans, '1688'), scans];
		expect(await (await fileIn(folders, '9.jpg'))?.text()).toBe('9.jpg');
	});

	it.each([
		['a path that leads out', '../secret.jpg'],
		['a whole path elsewhere', () => join(home, 'secret.jpg')],
		['a folder whose name begins the same', '../scans of others/theirs.jpg'],
		['a link that leads out', 'link.jpg'],
		['a folder', '1688'],
		['the folder itself', '.'],
		['one that is not there', '11.jpg'],
	])('is not given for %s', async (_, name) => {
		expect(await fileIn([scans], typeof name === 'string' ? name : name())).toBeNull();
	});

	it('is not given where no folder may be read, or the folder is gone', async () => {
		expect(await fileIn([], join(scans, '9.jpg'))).toBeNull();
		expect(await fileIn([join(home, 'gone')], '9.jpg')).toBeNull();
	});
});

it('lists the pictures of all folders as a person counts, and no other files', async () => {
	expect(await picturesIn([scans, join(home, 'gone'), join(home, 'scans of others')])).toEqual([
		'9.jpg',
		'10.jpg',
		'1688/a.PNG',
		'theirs.jpg',
	]);
});

it('knows since when a picture lies there, whatever its file says of its age', async () => {
	const [watched, before] = [join(home, 'watched'), Date.now() - 1000];
	await mkdir(join(watched, '1738'), { recursive: true });
	await writeFile(join(home, 'old.jpg'), '');
	await utimes(join(home, 'old.jpg'), 0, 0);
	await rename(join(home, 'old.jpg'), join(watched, '1738/old.jpg'));
	await symlink(join(home, 'gone.jpg'), join(watched, 'gone.jpg'));
	const found = await arrivalsIn([join(home, 'gone'), watched]);
	expect(found).toEqual([{ name: '1738/old.jpg', at: expect.any(Number) }]);
	expect(found[0]!.at).toBeGreaterThan(before);
});
