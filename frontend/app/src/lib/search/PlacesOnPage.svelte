<script lang="ts">
	// The places of a word on one page, each with the word as it stands in the picture. That is cut out when the person
	// comes near it.
	import { onDestroy, untrack } from 'svelte';
	import { wordsWithin, type Range, type Rect } from '@ra-atr/document';
	import { foundOn } from '@ra-atr/page-viewer';
	import { Button } from '@ui-kit/core/button';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { look } from '#lib/workspace/look.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';
	import { halvesOf, whyNot, type Place } from '#lib/workspace/replacing.ts';
	import { cutWords, inTurn, STRIP, type Crop } from './crops.ts';

	let {
		page,
		places,
		isNear,
		query,
		by,
		picked,
		shown,
		isPageOpen,
		onat,
		onshow,
		onpick,
	}: {
		page: ImageDocument;
		places: readonly Place[];
		isNear: boolean;
		query: string;
		by: string;
		picked: ReadonlySet<string>;
		/** The place that the person is at. */
		shown: Place | undefined;
		/** That is shown on its page. */
		isPageOpen: boolean;
		onat: (place: Place) => void;
		onshow: (place: Place) => void;
		onpick: (place: Place, isPicked: boolean) => void;
	} = $props();

	/** Null for a word whose place on the page is not known. */
	let crops = $state.raw<ReadonlyMap<string, Crop | null>>(new Map());
	let isGone = false;
	const missing = $derived(places.some(({ key }) => !crops.has(key)));

	$effect(() => {
		if (isNear && missing) void untrack(() => inTurn(cut));
	});
	onDestroy(() => {
		isGone = true;
		for (const crop of crops.values()) if (crop) URL.revokeObjectURL(crop.src);
	});

	async function cut(): Promise<void> {
		const wanted = places.filter(({ key }) => !crops.has(key));
		// They may have scrolled on, or replaced it, while other pages were cut.
		if (isGone || !isNear || wanted.length === 0) return;
		let made = new Map<string, Crop>();
		try {
			await wordPlaces.place(page);
			const picture = isGone ? null : await library.picture(page);
			const rects = new Map(
				wanted.flatMap((place) => {
					const rect = rectOf(place);
					return rect ? [[place.key, rect] as const] : [];
				}),
			);
			if (picture && rects.size > 0) made = await cutWords(picture, page.imageSize, rects);
		} catch {
			// The page beside the list says what is wrong with its picture.
		}
		if (isGone) {
			for (const { src } of made.values()) URL.revokeObjectURL(src);
			return;
		}
		crops = new Map([...crops, ...wanted.map(({ key }) => [key, made.get(key) ?? null] as const)]);
		// More were found, or drawn, while the picture was fetched.
		if (isNear && missing) void inTurn(cut);
	}

	/** Round all its words, where there are several. */
	function rectOf({ group, line: id, range }: Place): Rect | null {
		const line = page.lines.find((line) => line.id === id);
		if (!line) return null;
		const found = foundOn(page, [{ group, line: id, range, words: wordsWithin(line, range) }]);
		if (found.length === 0) return null;
		const x = Math.min(...found.map(({ rect }) => rect.x));
		const y = Math.min(...found.map(({ rect }) => rect.y));
		return {
			x,
			y,
			w: Math.max(...found.map(({ rect }) => rect.x + rect.w)) - x,
			h: Math.max(...found.map(({ rect }) => rect.y + rect.h)) - y,
		};
	}
</script>

{#snippet half(text: string, [from, to]: Range, now: string | undefined)}
	{text.slice(0, from)}<mark class={['text-foreground', now !== undefined && 'line-through']}
		>{text.slice(from, to)}</mark
	>{#if now !== undefined}<span class="sr-only">&nbsp;→&nbsp;</span><ins class="text-primary ml-1 font-medium no-underline"
		>{now}</ins
	>{/if}{text.slice(to)}
{/snippet}

<h2
	class="border-border bg-background text-muted-foreground sticky top-0 z-1 border-b px-3 py-1.5 text-xs font-medium"
>
	{t('page.number', { n: numberOf(page) })}
</h2>
<ul class="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-2 p-3">
	{#each places as place (place.key)}
		{const why = $derived(whyNot(place, query, by))}
		{const isOn = $derived(why === null && picked.has(place.key))}
		{const now = $derived(isOn && by ? halvesOf(place, query, by) : null)}
		{const isAt = $derived(place.key === shown?.key)}
		{const crop = $derived(crops.get(place.key))}
		<li
			class={[
				'relative rounded-md border [contain-intrinsic-size:auto_8.5rem] [content-visibility:auto]',
				isOn ? 'border-primary/75 bg-accent' : 'border-border',
				isAt && isPageOpen && 'ring-primary ring-2',
			]}
			data-replace-place={why ?? (isOn ? 'chosen' : 'open')}
			aria-current={isAt && isPageOpen ? 'true' : undefined}
			onfocusin={() => onat(place)}
		>
			<svelte:element
				this={why === null ? 'label' : 'div'}
				data-tip="none"
				class={['flex h-full flex-col gap-1.5 p-2 pb-10', why === null && 'cursor-pointer']}
			>
				<span
					class="bg-muted text-muted-foreground relative flex w-full items-center justify-center overflow-hidden rounded-sm text-xs"
					style:aspect-ratio="{STRIP.width} / {STRIP.height}"
					data-replace-crop={crop ? 'here' : crop === null ? 'none' : 'coming'}
				>
					{#if crop}
						<img src={crop.src} alt="" class="size-full" draggable="false" />
						<span
							class="absolute rounded-xs border-2"
							style:border-color={look.markLook.found.colour}
							style:left="{crop.word.x}%"
							style:top="{crop.word.y}%"
							style:width="{crop.word.w}%"
							style:height="{crop.word.h}%"
						></span>
					{:else if crop === null}
						{t('replace.nocrop')}
					{/if}
				</span>
				<span class="flex min-w-0 items-start gap-2 text-sm leading-5">
					{#if why === null}
						<Checkbox
							bind:checked={() => picked.has(place.key), (isPicked) => onpick(place, isPicked)}
							tabindex={isAt ? 0 : -1}
							data-tip="none"
							class="mt-0.5"
							aria-label={t('replace.pick.one', {
								written: place.written,
								page: numberOf(page),
								line: place.number,
							})}
						/>
					{/if}
					<span class="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap"
						>{@render half(place.text, place.range, now?.[0])}{#if place.rest}<br />{@render half(
								place
									.rest
									.source
									.text,
								place
									.rest
									.range,
								now?.[1],
							)}{/if}</span
					>
				</span>
			</svelte:element>
			<!-- Not in the label: it does not pick the place. -->
			<div
				class="pointer-events-none absolute inset-x-2 bottom-1.5 flex items-center justify-between gap-2"
			>
				<span class="text-muted-foreground truncate text-xs tabular-nums"
					>{[
						t('line.name', { n: place.number }),
						why ? t(`replace.why.${why}`) : place.isChecked ? t('replace.checked') : '',
					]
						.filter(Boolean)
						.join(' · ')}</span
				>
				<Button
					variant="secondary"
					size="xs"
					class="pointer-events-auto"
					tabindex={isAt ? 0 : -1}
					onclick={() => onshow(place)}
					data-action="replace-show">{t('replace.show')}</Button
				>
			</div>
		</li>
	{/each}
</ul>
