<script lang="ts">
	// The box that says what to do in a step of the tour. It stands by the thing that the step is about, which has a frame.
	import type { Attachment } from 'svelte/attachments';
	import { Button } from '@ui-kit/core/button';
	import { Check } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, TOUR_KEYS } from '#lib/keys.ts';
	import { pointOut, type Place } from './point-out.ts';
	import { tour } from './tour.svelte.ts';

	let {
		name,
		words,
		keys,
		place,
		class: className,
		count,
		isDone,
		onnext,
		onbegin,
	}: {
		/** The step, for the tests. */
		name: string;
		words: string;
		/** How it is done with the keyboard, for whoever came here with it. */
		keys?: string | undefined;
		place: Place;
		/** Where it stands beside that. */
		class?: string;
		/** Which step it is, of how many; undefined between two parts. */
		count?: { n: number; total: number } | undefined;
		isDone: boolean;
		onnext: () => void;
		/** It is there for the first time. */
		onbegin?: (box: HTMLElement) => void;
	} = $props();

	let isPlaced = $state(false);
	$effect(() => pointOut(place, (is) => (isPlaced = is)));
	const begin: Attachment<HTMLElement> = (box) => onbegin?.(box);
</script>

<section
	class={[
		// It is there at once. WebKit leaves a transition at its beginning on what is placed by another element: the box
		// would stay unseen in the desktop app.
		'bg-popover text-popover-foreground shadow-float fixed z-40 flex w-80 flex-col gap-3 rounded-lg p-3 text-sm outline-none print:hidden',
		isPlaced
			? [
					'my-2 [position-anchor:--tour] [position-try-fallbacks:flip-block] [position-visibility:always]',
					className,
				]
			: 'right-6 bottom-11',
	]}
	aria-label={t('tour')}
	tabindex="-1"
	data-tour={name}
	{@attach begin}
>
	<div class="flex flex-col gap-1.5 leading-5" aria-live="polite">
		<p>{words}</p>
		{#if keys}<p class="text-muted-foreground text-xs leading-4">{keys}</p>{/if}
	</div>
	<div class="flex items-center gap-1">
		{#if count}
			<span class="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
				{t('n.of', count)}
			</span>
		{/if}
		<span class="text-success flex items-center gap-1 px-1.5 text-xs" aria-live="polite">
			{#if isDone && count}<Check class="size-3.5" aria-hidden="true" />{t('done')}{/if}
		</span>
		<Button
			variant="secondary"
			size="sm"
			class="ml-auto"
			aria-keyshortcuts={keyOf(TOUR_KEYS.end)}
			onclick={() => tour.end()}
			data-tour-action="end">{t('tour.end')}</Button
		>
		<Button
			variant={isDone ? 'default' : 'secondary'}
			size="sm"
			aria-keyshortcuts={keyOf(TOUR_KEYS.next)}
			onclick={onnext}
			data-tour-action="next">{t(isDone ? 'tour.next' : 'tour.skip')}</Button
		>
	</div>
</section>
