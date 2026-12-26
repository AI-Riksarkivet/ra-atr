<script lang="ts">
	// Adapted from Baby UI's `file-upload` (https://github.com/kanakkholwal/baby-ui, Apache-2.0; see THIRD_PARTY.md). A
	// place to drop files or folders on, or to click and choose them. A picture that is pasted anywhere on the page
	// counts as dropped. What to do with the files is the caller's; what is not of the kind asked for is given apart.
	import type { Component, Snippet } from 'svelte';
	import { cn } from '@ui-kit/core/utils';
	import { ImageUp, type LucideProps } from '@lucide/svelte';
	import {
		chosenFolder,
		droppedFiles,
		pastedFiles,
		sortOut,
		type Dropped,
		type SortedOut,
	} from './files.ts';

	let {
		accept,
		title,
		dropping,
		hint,
		icon: Icon = ImageUp,
		pick,
		copiedPicture,
		onfiles,
		onrefused,
		onfailed,
		class: className,
		children,
	}: {
		/** As for a file input: `image/*,.pdf`. */
		accept: string;
		/** What to do here. */
		title: string;
		/** In its place while files are held over the zone. */
		dropping: string;
		/** Which files it takes. */
		hint?: string;
		/** What stands for them. */
		icon?: Component<LucideProps>;
		/** How to ask for files, or for a folder, where a file input cannot; null when nothing was chosen. */
		pick?: (accept: string, isFolder: boolean) => Promise<Dropped | null>;
		/** How to ask for a copied picture where a page is not given it with the paste. */
		copiedPicture?: () => Promise<File[]>;
		/** There are files of the asked kind; with the folder's name where a folder was given. */
		onfiles: (dropped: SortedOut) => void;
		/** None of them was of that kind; or it was a folder with nothing in it. */
		onrefused?: (dropped: SortedOut) => void;
		/** They could not be read. */
		onfailed?: (why: unknown) => void;
		class?: string;
		/** More ways to begin, under the text; `browse` opens the file dialog, for a folder when it is told so. */
		children?: Snippet<[browse: (folder?: boolean) => void]>;
	} = $props();

	const id = $props.id();
	let zone: HTMLElement;
	let files: HTMLInputElement;
	let folder: HTMLInputElement;
	/** Over the zone, or over something in it: each has its own enter and leave. */
	let depth = $state(0);

	function take(dropped: Dropped): void {
		const sorted = sortOut(dropped, accept);
		if (sorted.files.length > 0) return onfiles(sorted);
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
		'border-field-line group/zone relative flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-4 text-center',
		'transition-[border-color,background-color] duration-(--duration-base) ease-(--ease-ui-out)',
		'hover:border-muted-foreground has-[[data-browse]:hover]:bg-accent/40',
		'data-dragging:border-primary data-dragging:bg-primary/5 data-dragging:border-solid',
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
	<!-- The whole zone is the button; what else can be pressed in it lies above. -->
	<button
		type="button"
		data-browse
		class="focus-visible:ring-ring absolute inset-0 cursor-pointer outline-none focus-visible:ring-2"
		aria-labelledby="{id}-title"
		aria-describedby={hint ? `${id}-hint` : undefined}
		onclick={() => browse()}
	></button>
	<Icon
		aria-hidden="true"
		strokeWidth={1.25}
		class="text-muted-foreground group-data-dragging/zone:text-primary pointer-events-none size-7 transition-[translate,color] duration-(--duration-base) group-data-dragging/zone:-translate-y-1"
	/>
	<div class="pointer-events-none flex flex-col gap-1 text-balance">
		<p id="{id}-title" aria-hidden="true">
			{depth > 0 ? dropping : title}
		</p>
		{#if hint}<p id="{id}-hint" class="text-muted-foreground text-xs">{hint}</p>{/if}
	</div>
	{#if children}
		<div class="relative flex flex-wrap items-center justify-center gap-2">
			{@render children(browse)}
		</div>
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
			take({ files: [...(e.currentTarget.files ?? [])] });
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
