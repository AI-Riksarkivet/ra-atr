<script lang="ts">
	// A tool of the toolbar: an icon, whose tip says what it does and by which key.
	import type { Component } from 'svelte';
	import type { LucideProps } from '@lucide/svelte';
	import { Button, type ButtonProps } from '@ui-kit/core/button';
	import { keyOf, type Key } from '#lib/keys.ts';
	import { tip } from '#lib/ui/tips/index.ts';

	let {
		label,
		about,
		icon: Icon,
		key,
		pressed,
		isOff = false,
		size = 'icon-sm',
		onclick,
		...rest
	}: Omit<ButtonProps, 'children' | 'onclick'> & {
		label: string;
		/** More on what it does, after its name in the tip. */
		about?: string;
		icon: Component<LucideProps>;
		/** The key that does the same. */
		key?: Key;
		/** For a tool that is on or off. */
		pressed?: boolean;
		/** There is nothing for it to do now. It keeps the keyboard, for there may be in a moment. */
		isOff?: boolean;
		onclick: () => void;
	} = $props();
</script>

<Button
	{...rest}
	{size}
	variant={pressed ? 'secondary' : 'ghost'}
	aria-label={label}
	aria-pressed={pressed}
	aria-disabled={isOff || undefined}
	aria-keyshortcuts={key && keyOf(key)}
	{...tip(about)}
	onclick={() => !isOff && onclick()}
>
	<!-- As large in the smaller button. -->
	<Icon class="size-4" />
</Button>
