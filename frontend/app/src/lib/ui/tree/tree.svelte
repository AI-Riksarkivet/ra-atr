<script lang="ts" generics="T">
	// The design system's file tree (`@ui-kit/core/file-tree`, adapted there from Baby UI's) for rows of the caller's
	// own: text of any length, marks before and after it, controls in it. Its nodes, its flattening, its keys and the way
	// a folder folds are the same. What differs:
	//   · `row` draws the row. A control in it takes `tabindex={active ? 0 : -1}`, so that the whole tree is one stop.
	//   · The arrow keys choose the row that they go to, and a row that is chosen elsewhere is scrolled into view, a
	//     folder's with what is in it.
	//   · A click opens a folder and does not close it: a folder's row is also chosen to be looked at. The caller draws
	//     what closes it (`toggle`).
	//   · A folder's row can stick to the top of the list for as long as its rows pass.
	//   · Rows can be wider than the list. The arrow keys that have nothing else to do on a row move it sideways.
	import { untrack, type Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { type FileTreeNode, flatten, isFolder, nodeId } from '@ui-kit/core/file-tree';
	import { cn } from '@ui-kit/core/utils';
	import { bringIntoView } from '#lib/ui/into-view.ts';

	interface Row {
		id: string;
		node: FileTreeNode<T>;
		folder: boolean;
		expanded: boolean;
		selected: boolean;
		/** The row is the tree's tab stop. */
		active: boolean;
		toggle: () => void;
	}

	let {
		tree,
		label,
		expandedIds,
		onExpandedIdsChange,
		selected,
		onSelectedChange,
		onactivate,
		onkey,
		row,
		rowClass,
	}: {
		/** Each node's `name` is what a screen reader says of its row. */
		tree: FileTreeNode<T>[];
		label: string;
		/** Which folders are open; one that is not named is. */
		expandedIds: Record<string, boolean>;
		onExpandedIdsChange: (expandedIds: Record<string, boolean>) => void;
		selected: string | null;
		/** `part`: what was clicked in the row, where it was chosen with the pointer. */
		onSelectedChange: (id: string, part: Element | null) => void;
		/** A row was entered: Enter or F2 on a leaf, a double click on any. */
		onactivate: (id: string) => void;
		/** A key on a row, before the tree takes it; true: it is dealt with. */
		onkey?: (event: KeyboardEvent, id: string) => boolean;
		row: Snippet<[Row]>;
		rowClass?: (node: FileTreeNode<T>) => string;
	} = $props();

	const uid = $props.id();
	let root = $state<HTMLElement>();
	let focused = $state<string | null>(null);

	const rows = $derived(flatten(tree, expandedIds, true));
	const shown = (id: string | null): boolean => id !== null && rows.some((r) => r.id === id);
	const activeId = $derived(shown(focused) ? focused : shown(selected) ? selected : rows[0]?.id);

	/** How far an arrow key moves rows that are wider than the list, in pixels. */
	const SIDEWAYS = 80;

	/** What is in a row and does something of its own when it is clicked. */
	const CONTROL = 'button, a, input, textarea, select, form, [role=menuitem]';

	const rowElement = (id: string) =>
		root?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);

	/** Give a row the keyboard; where it is not there any more, or none is named, the row that Tab comes to. */
	export function focusRow(id: string | null): void {
		focused = id;
		if (activeId) rowElement(activeId)?.focus({ preventScroll: true });
	}

	function setExpanded(id: string, next: boolean): void {
		onExpandedIdsChange({ ...expandedIds, [id]: next });
	}

	function go(id: string | undefined): void {
		if (id === undefined) return;
		focusRow(id);
		onSelectedChange(id, null);
	}

	/** Move the rows of a folder that are wider than the list; false where they go no further. */
	function moveSideways(row: Element, way: 1 | -1): boolean {
		const branch = row.closest('[data-slot=tree-branch]');
		if (!branch) return false;
		const { scrollLeft } = branch;
		branch.scrollLeft += way * SIDEWAYS;
		return branch.scrollLeft !== scrollLeft;
	}

	function onclick(event: MouseEvent, id: string, folder: boolean, expanded: boolean): void {
		const part = event.target as Element;
		const control = part.closest(CONTROL);
		if (control && event.currentTarget !== control) return;
		// A drag over a row's text selects the text.
		if (!getSelection()?.isCollapsed) return;
		if (folder && !expanded) setExpanded(id, true);
		onSelectedChange(id, part);
	}

	function onkeydown(event: KeyboardEvent, id: string): void {
		if (event.target !== event.currentTarget) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const at = rows.findIndex((r) => r.id === id);
		const { isFolder: folder, expanded, parent } = rows[at];
		if (!onkey?.(event, id))
			switch (event.key) {
				case 'ArrowDown':
					go(rows[at + 1]?.id);
					break;
				case 'ArrowUp':
					go(rows[at - 1]?.id);
					break;
				case 'ArrowRight':
					if (folder && !expanded) setExpanded(id, true);
					else if (rows[at + 1]?.parent === id) go(rows[at + 1].id);
					else moveSideways(event.currentTarget as Element, 1);
					break;
				case 'ArrowLeft':
					if (folder && expanded) setExpanded(id, false);
					else if (parent !== null && !moveSideways(event.currentTarget as Element, -1)) go(parent);
					break;
				case 'Home':
					go(rows[0].id);
					break;
				case 'End':
					go(rows.at(-1)!.id);
					break;
				case ' ':
				case 'Enter':
				case 'F2':
					if (folder && event.key !== 'F2') setExpanded(id, !expanded);
					else onactivate(id);
					break;
				default:
					return;
			}
		event.preventDefault();
	}

	/** Bring a row into view, a folder with its rows if the keyboard is not in the tree. */
	function show(element: HTMLElement, folder: boolean): void {
		const branch = element.parentElement!;
		// A folder's row that is stuck to the top is in view though its place in the list is not.
		const stuck = element.getBoundingClientRect().top > branch.getBoundingClientRect().top + 1;
		if (stuck) bringIntoView(branch, 'start');
		else bringIntoView(folder && !root?.contains(document.activeElement) ? branch : element);
	}

	/** Bring a row into view that was chosen before: it was changed, or has another place now. */
	export function showRow(id: string): void {
		const row = rows.find((row) => row.id === id);
		const element = rowElement(id);
		if (row && element) show(element, row.isFolder);
	}

	/**
	 * A row that is chosen comes into view; and it takes the keyboard with it when that is on another row, or in it. Only
	 * at that moment: what it reads must not have it done again when the keyboard goes on to another row, as with the press
	 * of a mouse that is about to choose that one.
	 */
	const chosen =
		(id: string, folder: boolean): Attachment<HTMLElement> =>
		(element) =>
			untrack(() => {
				const holder = document.activeElement;
				show(element, folder);
				if (root?.contains(holder) && !element.contains(holder)) focusRow(id);
			});
</script>

{#snippet branch(
	node: FileTreeNode<T>,
	parent: string | null,
	depth: number,
	position: number,
	siblings: number,
)}
	{const id = $derived(nodeId(node, parent))}
	{const folder = $derived(isFolder(node))}
	{const expanded = $derived(folder && (expandedIds[id] ?? true))}
	{const isSelected = $derived(selected === id)}
	{const group = $derived(`${uid}-${encodeURIComponent(id)}`)}
	<div role="none">
		<div
			data-slot="tree-item"
			data-row={id}
			role="treeitem"
			aria-label={node.name}
			aria-level={depth + 1}
			aria-posinset={position}
			aria-setsize={siblings}
			aria-selected={isSelected}
			aria-expanded={folder ? expanded : undefined}
			aria-owns={folder ? group : undefined}
			tabindex={activeId === id ? 0 : -1}
			class={cn(
				// The marks of the chosen row and of the keyboard lie over the row: parts of it can have a ground of their own.
				'focus-visible:after:ring-ring relative transition-colors duration-(--duration-fast) outline-none after:pointer-events-none after:absolute after:inset-0 after:z-2 focus-visible:after:ring-2 focus-visible:after:ring-inset',
				rowClass?.(node),
				isSelected && 'bg-accent after:shadow-[inset_2px_0_0_0_var(--primary)]',
			)}
			onkeydown={(event) => onkeydown(event, id)}
			onclick={(event) => onclick(event, id, folder, expanded)}
			ondblclick={(event) => {
				if ((event.target as Element).closest(CONTROL)) return;
				getSelection()?.removeAllRanges();
				onactivate(id);
			}}
			onfocus={() => (focused = id)}
			{@attach isSelected && chosen(id, folder)}
		>
			{@render row({
				id,
				node,
				folder,
				expanded,
				selected: isSelected,
				active: activeId === id,
				toggle: () => setExpanded(id, !expanded),
			})}
		</div>
		{#if folder}
			<!-- The row of a grid folds and unfolds it. Unfolded, it is no grid any more: WebKit keeps the height of such a
			     row when the list is made narrower or wider, and cuts off lines that need more. -->
			<div
				role="none"
				inert={!expanded}
				data-open={expanded ? '' : undefined}
				class="grid grid-rows-[0fr] duration-(--duration-base) ease-(--ease-ui-out) data-open:block data-open:grid-rows-[1fr] motion-safe:transition-[grid-template-rows] motion-safe:data-open:[transition:grid-template-rows_var(--duration-base)_var(--ease-ui-out),display_0s_var(--duration-base)_allow-discrete]"
			>
				<!-- A row that is wider than the list is moved under it, with the rows of its folder. Chrome would make another
				     stop of it for the Tab key. -->
				<div
					id={group}
					role="group"
					class="min-h-0 overflow-x-auto overflow-y-hidden outline-none"
					tabindex="-1"
					data-slot="tree-branch"
				>
					<div class="min-w-min" role="none">
						{#each node.children ?? [] as child, i (nodeId(child, id))}
							{@render branch(child, id, depth + 1, i + 1, node.children?.length ?? 0)}
						{/each}
					</div>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

<div
	data-slot="tree"
	role="tree"
	aria-label={label}
	bind:this={root}
	onfocusout={({ relatedTarget }) => {
		// The keyboard has left: the chosen row is the tab stop again.
		if (!(relatedTarget instanceof Node && root?.contains(relatedTarget))) focused = null;
	}}
>
	{#each tree as node, i (nodeId(node, null))}
		{@render branch(node, null, 0, i + 1, tree.length)}
	{/each}
</div>
