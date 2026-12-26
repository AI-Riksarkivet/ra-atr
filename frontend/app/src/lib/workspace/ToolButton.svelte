<script lang="ts">
	// A tool of the toolbar: an icon, whose tip says what it does and by which key.
	import type { Component } from 'svelte';
	import type { LucideProps } from '@lucide/svelte';
	import { Button, type ButtonProps } from '@ui-kit/core/button';
	import { keyOf, type Key } from '#lib/keys.ts';

	let {
		label,
		icon: Icon,
		key,
		pressed,
		...rest
	}: Omit<ButtonProps, 'children'> & {
		label: string;
		icon: Component<LucideProps>;
		/** The key that does the same. */
		key?: Key;
		/** For a tool that is on or off. */
		pressed?: boolean;
	} = $props();
</script>

<Button
	{...rest}
	size="icon-sm"
	variant={pressed ? 'secondary' : 'ghost'}
	aria-label={label}
	aria-pressed={pressed}
	aria-keyshortcuts={key && keyOf(key)}
>
	<Icon />
</Button>
