<script lang="ts">
	// The field of a table's cell that is being written in. It lies over the cell and grows over the ones beside it: the
	// columns stay as wide as they are until the text is taken. That it is however the person leaves the field, with a key
	// or with a press anywhere else. Escape alone leaves the cell as it was.
	import { onDestroy, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { on } from 'svelte/events';
	import type { Way } from './table-steps.ts';

	let {
		text,
		isNew,
		label,
		onsave,
		oncancel,
	}: {
		/** What stands in the cell. */
		text: string;
		/** It is written anew: the first letter was typed on the cell, and comes into the empty field. */
		isNew: boolean;
		label: string;
		/** Take what was written, and go on that way; null: stay. */
		onsave: (written: string, way: Way | null) => void;
		oncancel: () => void;
	} = $props();

	let written = $state(untrack(() => (isNew ? '' : text)));
	let done = false;

	function save(way: Way | null): void {
		if (done) return;
		done = true;
		onsave(written, way);
	}

	function onkeydown(e: KeyboardEvent): void {
		// An input method is still composing a letter.
		if (e.isComposing) return;
		const way: Way | undefined = {
			Enter: e.shiftKey ? 'up' : 'down',
			Tab: e.shiftKey ? 'before' : 'next',
			// Who types figure after figure goes on with the arrows; in a text that is being corrected they move the caret.
			...(isNew && { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }),
		}[e.key] as Way | undefined;
		if (way) save(way);
		else if (e.key === 'Escape') {
			done = true;
			oncancel();
		} else return;
		e.preventDefault();
		e.stopPropagation();
	}

	const takeFocus: Attachment<HTMLTextAreaElement> = (field) => {
		field.focus({ preventScroll: true });
		field.setSelectionRange(field.value.length, field.value.length);
	};

	onDestroy(() => save(null));
	// The window is closed or put away, maybe for good.
	$effect(() => on(window, 'pagehide', () => save(null)));
</script>

<textarea
	bind:value={written}
	rows={1}
	class="bg-card outline-primary absolute top-0 left-0 z-10 field-sizing-content min-h-full max-w-[48ch] min-w-full resize-none px-2 py-1 text-sm leading-6 font-normal shadow-md outline-2 -outline-offset-2"
	aria-label={label}
	spellcheck="false"
	{onkeydown}
	onblur={() => {
		// Another window has the keyboard for a while: the cell is still being written in.
		if (document.hasFocus()) save(null);
	}}
	{@attach takeFocus}></textarea>
