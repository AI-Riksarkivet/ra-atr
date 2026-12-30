<script lang="ts">
	// A button for what takes a while. While it waits, a ring turns in it beside what it waits for. It keeps its width:
	// both faces share one place, and one turns softly into the other. It keeps the keyboard, too, and no press gets
	// through. Adapted from Baby UI's button (see THIRD_PARTY.md).
	import { Button, type ButtonProps } from '@ui-kit/core/button';
	import { Spinner } from '@ui-kit/core/spinner';

	let {
		isWaiting,
		waits,
		onclick,
		children,
		...rest
	}: Omit<ButtonProps, 'onclick' | 'href'> & {
		isWaiting: boolean;
		/** What it says meanwhile. */
		waits: string;
		onclick?: () => void;
	} = $props();

	const FACE =
		'col-start-1 row-start-1 flex items-center justify-center gap-[inherit] transition-[opacity,filter] duration-(--duration-base)';
	const AWAY = 'opacity-0 blur-[3px]';
</script>

<Button
	{...rest}
	aria-busy={isWaiting || undefined}
	aria-disabled={isWaiting || rest['aria-disabled'] || undefined}
	onclick={(e: MouseEvent) => {
		// Nor is a form sent once more.
		if (isWaiting) e.preventDefault();
		else onclick?.();
	}}
>
	<span class="grid gap-[inherit]">
		<span class={[FACE, isWaiting && AWAY]} aria-hidden={isWaiting}>{@render children?.()}</span>
		<span class={[FACE, !isWaiting && AWAY]} aria-hidden={!isWaiting}>
			<Spinner
				size="sm"
				label=""
				aria-hidden="true"
				class={['text-current', !isWaiting && '[&_svg]:[animation-play-state:paused]']}
			/>{waits}
		</span>
	</span>
</Button>
<!-- Beside it, for in it this would be a part of its name. -->
<span class="sr-only" aria-live="polite">{isWaiting ? waits : ''}</span>
