<script lang="ts">
	// All of a volume that was found, or only some of its pages; or, of one that is open, those that are not yet. Their
	// numbers are written or their pictures pressed: both say the same.
	import { tick } from 'svelte';
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { amountOf } from '#lib/amounts.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import type { FoundVolume } from '#lib/library/open-archive.ts';
	import { scans } from '#lib/scans/scans.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { asRanges, numbersIn } from './page-numbers.ts';

	let {
		found,
		isAdding = false,
		onopen,
		oncancel,
	}: {
		found: FoundVolume;
		/** The volume is open: only the pages that are not are to be chosen from. */
		isAdding?: boolean;
		/** `numbers`: only these pages. */
		onopen: (numbers?: ReadonlySet<number>) => void;
		oncancel: () => void;
	} = $props();

	const id = $props.id();
	let asksForSome = $state(false);
	const isChoosing = $derived(isAdding || asksForSome);
	let text = $state('');
	const all = $derived(found.pages.map(({ number }) => number));
	/** Those that are open are nothing to choose from where others are added to them. */
	const offered = $derived(
		isAdding ? found.pages.filter(({ number }) => !found.here.has(number)) : found.pages,
	);
	const named = $derived(numbersIn(text, all));
	const chosen = $derived(new Set([...named.numbers].filter((number) => !found.here.has(number))));

	/** Those that are named, but need not be opened. */
	const alreadyHere = $derived([...named.numbers].filter((number) => found.here.has(number)));

	let pictures = $state<HTMLElement>();
	/** The first of what is typed comes into view among the pictures. */
	async function showFirst(): Promise<void> {
		await tick();
		const first = pictures?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
		if (first && pictures) pictures.scrollTop = first.offsetTop - pictures.offsetTop;
	}

	function press(number: number): void {
		const numbers = new Set(chosen);
		if (!numbers.delete(number)) numbers.add(number);
		text = asRanges(numbers, all);
	}

	function open(e: SubmitEvent): void {
		e.preventDefault();
		if (chosen.size > 0) onopen(chosen);
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !e.defaultPrevented && oncancel()} />

<form class="flex flex-col gap-3" onsubmit={open} data-choose-pages>
	<div>
		<h2 class="text-base font-medium break-words">{found.title}</h2>
		{#if found.about}<p class="text-sm break-words">{found.about}</p>{/if}
		<p class="text-muted-foreground text-sm">
			{amountOf('pages', all.length)}{#if found.host}, {found.host}{/if}{#if found.here.size > 0}.
				{amountOf('choose.here', found.here.size)}{/if}
		</p>
	</div>
	{#if isChoosing}
		<div class="flex flex-col gap-1">
			<label class="text-sm font-medium" for="{id}-pages">{t('choose.field')}</label>
			<Input
				id="{id}-pages"
				bind:value={text}
				placeholder={t('choose.such')}
				aria-describedby="{id}-how"
				oninput={showFirst}
				autocomplete="off"
				{@attach (field: HTMLElement) => field.focus()}
			/>
			<p id="{id}-how" class="text-muted-foreground text-xs">
				{t('choose.how')}
				{isAdding ? '' : t('choose.later')}
			</p>
		</div>
		<ul
			bind:this={pictures}
			class="grid max-h-80 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 overflow-y-auto p-1"
			aria-label={t('choose.field')}
		>
			{#each offered as { number, label, thumb } (number)}
				{const isHere = $derived(found.here.has(number))}
				<li>
					<Button
						variant="ghost"
						class={[
							'flex h-auto w-full flex-col gap-1 p-1.5 text-xs',
							chosen.has(number) && CHOSEN,
						]}
						aria-pressed={chosen.has(number)}
						aria-label={t('choose.page', { n: number })}
						title={label}
						disabled={isHere}
						onclick={() => press(number)}
					>
						<span class="bg-muted flex h-20 w-full items-center justify-center overflow-hidden">
							<img
								src={thumb}
								alt=""
								loading="lazy"
								decoding="async"
								crossorigin="anonymous"
								draggable="false"
								class="max-h-full max-w-full"
							/>
						</span>
						<span class="tabular-nums"
							>{isHere ? t('choose.open.already', { n: number }) : number}</span
						>
					</Button>
				</li>
			{/each}
		</ul>
		{#if named.unknown || named.isPast || alreadyHere.length > 0}
			<Alert.Root variant="warning" size="sm" live="polite">
				<Alert.Description>
					{#if named.unknown}{t('choose.unknown', { what: named.unknown })}{:else if named.isPast}{t(
							'choose.past',
							{
								n: all.at(
									-1,
								)!,
							},
						)}{:else}{amountOf('choose.already', alreadyHere.length, {
							pages: asRanges(new Set(alreadyHere), all),
						})}{/if}
				</Alert.Description>
			</Alert.Root>
		{/if}
	{/if}
	{#if scans.automatic.cut}
		<p class="text-muted-foreground text-xs text-pretty">{t('choose.cut')}</p>
	{/if}
	<div class="flex flex-wrap items-center gap-2">
		{#if isChoosing}
			<Button type="submit" disabled={chosen.size === 0} data-action="open-chosen">
				{chosen.size === 0
					? t('choose.none')
					: amountOf(isAdding ? 'choose.add' : 'choose.open', chosen.size)}
			</Button>
			<Button variant="secondary" onclick={() => onopen()}>
				{isAdding ? t('choose.add.all', { n: offered.length }) : t('choose.all', { n: all.length })}
			</Button>
		{:else}
			<Button
				onclick={() => onopen()}
				data-action="open-all"
				{@attach (button: HTMLElement) => button.focus()}
			>
				{t('choose.all', { n: all.length })}
			</Button>
			<Button variant="secondary" onclick={() => (asksForSome = true)} data-action="choose-pages">
				{t('choose.some')}
			</Button>
		{/if}
		<Button variant="secondary" onclick={oncancel}>{t('cancel')}</Button>
	</div>
</form>
