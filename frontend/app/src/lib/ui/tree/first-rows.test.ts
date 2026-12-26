import type { FileTreeNode } from '@ui-kit/core/file-tree';
import { expect, test } from 'vitest';
import { firstRows } from './first-rows.ts';

const leaf = (name: string): FileTreeNode => ({ id: name, name });
const TREE: FileTreeNode[] = [
	{ id: 'A', name: 'A', folder: true, children: [leaf('a1'), leaf('a2')] },
	{ id: 'B', name: 'B', folder: true, children: [] },
	{ id: 'C', name: 'C', folder: true, children: [leaf('c1'), leaf('c2'), leaf('c3')] },
];

const names = (tree: readonly FileTreeNode[]): string =>
	tree
		.map(({ name, children = [] }) => name + children.map((c) => `.${c.name}`).join(''))
		.join(' ');

test('so many rows of a tree are its first ones, folders and leaves alike', () => {
	const by = [0, 1, 2, 3, 4, 5, 6, 7, 8, 100].map((count) => names(firstRows(TREE, count)));
	expect(by).toEqual([
		'',
		'A',
		'A.a1',
		'A.a1.a2',
		'A.a1.a2 B',
		'A.a1.a2 B C',
		'A.a1.a2 B C.c1',
		'A.a1.a2 B C.c1.c2',
		'A.a1.a2 B C.c1.c2.c3',
		'A.a1.a2 B C.c1.c2.c3',
	]);
});

test('a folder that is whole stays the same object: its rows are not drawn anew when more are added', () => {
	expect(firstRows(TREE, 5)[0]).toBe(TREE[0]);
	expect(firstRows(TREE, 7)[2]).not.toBe(TREE[2]);
});
