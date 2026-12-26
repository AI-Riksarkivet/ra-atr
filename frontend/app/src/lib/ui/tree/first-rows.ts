import type { FileTreeNode } from '@ui-kit/core/file-tree';

/** The first rows of folders with leaves in them, so many; a folder that has more of them than fit is cut short. */
export function firstRows<T>(tree: readonly FileTreeNode<T>[], count: number): FileTreeNode<T>[] {
	const first: FileTreeNode<T>[] = [];
	let left = count;
	for (const node of tree) {
		if (left <= 0) break;
		const { children = [] } = node;
		left -= 1 + children.length;
		// Below zero: so many of its leaves are too many.
		first.push(left >= 0 ? node : { ...node, children: children.slice(0, left) });
	}
	return first;
}
