<script lang="ts">
	// Pictures dropped anywhere in the app are opened, and in the desktop app the volumes that are opened from outside it.
	// Without this the browser would leave the app to show the picture
	// itself, and a reading that is under way would be lost.
	//
	// The app's own pictures all have `draggable="false"`: Chrome counts one that is dragged among the files.
	import { ImageUp } from '@lucide/svelte';
	import { toast } from '@ui-kit/core/toast';
	import { watchDrops, watchOpened } from '#lib/computer.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { droppedFiles, isEmptyFolder, sortOut, type Dropped } from '#lib/ui/drop-zone/index.ts';
	import { OPENED, openFiles, whyFailed, whyRefused } from './open.ts';

	/** Over the window, or over something in it: each has its own enter and leave. */
	let depth = $state(0);

	$effect(() =>
		watchDrops?.(OPENED, {
			onheld: (isHeld) => (depth = isHeld ? 1 : 0),
			ondropped: (files) => void open(files),
		}),
	);

	$effect(() => {
		// Not before the volumes of the last visit are back: a person is asked before one of them gives way to its file.
		if (library.restored) return watchOpened?.(OPENED, (files) => void open(files));
	});

	const holds = (e: DragEvent, type: string): boolean => !!e.dataTransfer?.types.includes(type);
	/** Files, and not a text or a link that is dragged within the page. */
	const holdsFiles = (e: DragEvent): boolean => !watchDrops && holds(e, 'Files');
	/** A link, or what WebKit makes of files on Linux: neither is to lead away from the app. In a text field it is text. */
	const holdsAddress = (e: DragEvent): boolean =>
		!holds(e, 'Files') &&
		holds(e, 'text/uri-list') &&
		!(e.target as Element).closest?.('input, textarea');
	const leadsAway = (e: DragEvent): boolean => holdsFiles(e) || holdsAddress(e);

	async function open(files: Promise<Dropped>): Promise<void> {
		try {
			const sorted = sortOut(await files, OPENED);
			const refusal = whyRefused(sorted);
			if (sorted.files.length > 0 || isEmptyFolder(sorted)) await openFiles(sorted);
			else if (refusal) toast.warning(refusal);
		} catch (why) {
			toast.warning(whyFailed(why));
		}
	}

	function ondrop(e: DragEvent): void {
		depth = 0;
		// A place of its own has taken it, or it is a text.
		if (e.defaultPrevented || !e.dataTransfer || !leadsAway(e)) return;
		e.preventDefault();
		void open(droppedFiles(e.dataTransfer));
	}
</script>

<!-- `dragenter` has to be accepted, too: Chrome refuses what is let go straight after one that was not. -->
<svelte:window
	ondragenter={(e) => {
		if (leadsAway(e)) e.preventDefault();
		if (holdsFiles(e)) depth++;
	}}
	ondragover={(e) => leadsAway(e) && e.preventDefault()}
	ondragleave={(e) => holdsFiles(e) && depth--}
	{ondrop}
/>

{#if depth > 0}
	<div class="bg-background/85 pointer-events-none fixed inset-0 z-50 p-4" data-drop-anywhere>
		<div
			class="border-primary bg-primary/5 flex size-full flex-col items-center justify-center gap-4 rounded-lg border text-lg"
		>
			<ImageUp class="text-primary size-10" strokeWidth={1.25} aria-hidden="true" />
			{t('add.dropping')}
		</div>
	</div>
{/if}
