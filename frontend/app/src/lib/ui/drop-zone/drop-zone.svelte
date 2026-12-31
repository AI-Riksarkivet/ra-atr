<script lang="ts">
	// Adapted from Baby UI's `file-upload` (https://github.com/kanakkholwal/baby-ui, Apache-2.0; see THIRD_PARTY.md). A
	// place to drop files or folders on, or to click and choose them. A picture that is pasted anywhere on the page
	// counts as dropped. What to do with the files is the caller's; what is not of the kind asked for is given apart.
	import type { Snippet } from 'svelte';
	import { cn } from '@ui-kit/core/utils';
	import {
		chosenFiles,
		chosenFolder,
		droppedFiles,
		pastedFiles,
		isEmptyFolder,
		sortOut,
		type Dropped,
		type SortedOut,
	} from './files.ts';

	let {
		accept,
		title,
		dropping,
		hint,
		instead,
		pick,
		copiedPicture,
		onfiles,
		onrefused,
		onfailed,
		class: className,
		children,
		ways,
	}: {
		/** As for a file input: `image/*,.pdf`. */
		accept: string;
		/** What to do here. */
		title: string;
		/** In its place while files are held over the zone. */
		dropping: string;
		/** Which files it takes. */
		hint?: string;
		/** Takes the place of all that is said here, while there is something else to do in it. */
		instead?: Snippet;
		/** How to ask for files, or for a folder, where a file input cannot; null when nothing was chosen. */
		pick?: (accept: string, isFolder: boolean) => Promise<Dropped | null>;
		/** How to ask for a copied picture where a page is not given it with the paste. */
		copiedPicture?: () => Promise<File[]>;
		/** There are files of the asked kind; with the folder's name where a folder was given. Or it is an empty one. */
		onfiles: (dropped: SortedOut) => void;
		/** None of them was of that kind; or it was a folder with nothing in it. */
		onrefused?: (dropped: SortedOut) => void;
		/** They could not be read. */
		onfailed?: (why: unknown) => void;
		class?: string;
		/** More to say, under the hint. */
		children?: Snippet;
		/** The buttons to begin with, at its foot; `browse` opens the file dialog, for a folder when it is told so. */
		ways?: Snippet<[browse: (folder?: boolean) => void]>;
	} = $props();

	let zone: HTMLElement;
	let files: HTMLInputElement;
	let folder: HTMLInputElement;
	/** Over the zone, or over something in it: each has its own enter and leave. */
	let depth = $state(0);

	function take(dropped: Dropped): void {
		const sorted = sortOut(dropped, accept);
		if (sorted.files.length > 0 || isEmptyFolder(sorted)) return onfiles(sorted);
		// It was a text, or a link.
		if (sorted.refused.length === 0 && !sorted.folder) return;
		onrefused?.(sorted);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		zone.animate(
			{ translate: ['0', '-6px', '5px', '-3px', '2px', '0'] },
			{ duration: 260, easing: 'ease-out' },
		);
	}

	async function takeWhenRead(reading: Promise<Dropped | null>): Promise<void> {
		try {
			const dropped = await reading;
			if (dropped) take(dropped);
		} catch (why) {
			onfailed?.(why);
		}
	}

	function browse(wantsFolder = false): void {
		if (pick) void takeWhenRead(pick(accept, wantsFolder));
		else (wantsFolder ? folder : files).click();
	}
</script>

<svelte:window
	onpaste={(e) => {
		if (!e.clipboardData || (e.target as Element).closest?.('input, textarea')) return;
		void takeWhenRead(pastedFiles(e.clipboardData, copiedPicture));
	}}
/>

<div
	bind:this={zone}
	role="group"
	aria-label={title}
	data-slot="drop-zone"
	data-dragging={depth > 0 || undefined}
	class={cn(
		'bg-card border-field-line relative flex w-full flex-col rounded-lg border',
		'transition-[border-color] duration-(--duration-base) ease-(--ease-ui-out)',
		'has-[[data-browse]:hover]:border-muted-foreground data-dragging:border-primary data-dragging:ring-primary data-dragging:ring-1',
		className,
	)}
	ondragenter={(e) => {
		e.preventDefault();
		depth++;
	}}
	ondragover={(e) => e.preventDefault()}
	ondragleave={() => depth--}
	ondrop={(e) => {
		e.preventDefault();
		depth = 0;
		if (e.dataTransfer) void takeWhenRead(droppedFiles(e.dataTransfer));
	}}
>
	<div class="relative flex min-h-24 flex-1 flex-col justify-center gap-2 px-4 py-3">
		{#if instead}
			{@render instead()}
		{:else}
			<!-- All of it can be clicked, as well as the button at its foot that says so. For the keyboard and for who hears
			     the page that one is enough, so a click does not take the focus here either. -->
			<button
				type="button"
				data-browse
				class="absolute inset-0 cursor-pointer"
				tabindex="-1"
				aria-hidden="true"
				onmousedown={(e) => e.preventDefault()}
				onclick={() => browse()}
			></button>
			<div class="pointer-events-none flex flex-col gap-1">
				<p class="text-lg">{depth > 0 ? dropping : title}</p>
				{#if hint}<p class="text-muted-foreground text-xs">{hint}</p>{/if}
			</div>
			{#if children}<div class="relative">{@render children()}</div>{/if}
		{/if}
	</div>
	{#if ways}
		<div class="flex flex-wrap items-center gap-2 px-4 pb-4">{@render ways(browse)}</div>
	{/if}
	<input
		bind:this={files}
		type="file"
		class="sr-only"
		tabindex="-1"
		aria-hidden="true"
		{accept}
		multiple
		onchange={(e) => {
			take(chosenFiles(e.currentTarget.files));
			// So that the same file can be chosen again.
			e.currentTarget.value = '';
		}}
	/>
	<input
		bind:this={folder}
		type="file"
		class="sr-only"
		tabindex="-1"
		aria-hidden="true"
		webkitdirectory
		onchange={(e) => {
			if (e.currentTarget.files) take(chosenFolder(e.currentTarget.files));
			e.currentTarget.value = '';
		}}
	/>
</div>
