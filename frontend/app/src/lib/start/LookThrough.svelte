<script lang="ts">
	// What Riksarkivet has pictures of, one list at a time: a collection leads into the next list, a volume is opened. For
	// whoever knows what they are looking for, but not its reference code.
	import * as Alert from '@ui-kit/core/alert';
	import * as Breadcrumb from '@ui-kit/core/breadcrumb';
	import { Button } from '@ui-kit/core/button';
	import { SearchInput } from '@ui-kit/core/search-input';
	import { Skeleton } from '@ui-kit/core/skeleton';
	import { Spinner } from '@ui-kit/core/spinner';
	import { BookOpen, ChevronRight, Folder } from '@lucide/svelte';
	import type { Holding } from '@ra-atr/reading';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { library } from '#lib/library/library.svelte.ts';
	import { lookedThrough } from './looked-through.svelte.ts';

	let {
		opening,
		onopen,
	}: {
		/** The volume that is being fetched. */
		opening: string | null;
		onopen: (id: string) => void;
	} = $props();

	/** A year has two thousand archives: so many rows are drawn, and the search finds the others. */
	const MOST = 200;
	/** A list that is taken in at a glance needs no search. */
	const SHORT = 10;

	let wanted = $state('');
	let tries = $state(0);
	/** The button that was pressed is gone with its list, and the keyboard goes on in the next one. */
	let hasMoved = false;

	const nameOf = ({ name, date }: { name: string; date?: string }): string =>
		date ? `${name} (${date})` : name;
	const lower = (text: string): string => text.toLocaleLowerCase(getLocale());
	const isWanted = (holding: Holding): boolean =>
		lower(Object.values(holding).slice(1).join(' ')).includes(lower(wanted.trim()));

	function move(go: () => void): void {
		wanted = '';
		hasMoved = true;
		go();
	}

	function takeFocus(element: HTMLElement): void {
		if (hasMoved) element.focus({ preventScroll: true });
		hasMoved = false;
	}
</script>

<div class="flex flex-col gap-2" data-look-through>
	<Breadcrumb.Root label={t('holdings.path')}>
		<Breadcrumb.List class="gap-y-0.5">
			{#each lookedThrough.path as { id, name }, i (i)}
				{const words = $derived(name ?? 'Riksarkivet')}
				{#if i > 0}<Breadcrumb.Separator />{/if}
				<Breadcrumb.Item class="min-w-0" data-step={id}>
					{#if i < lookedThrough.path.length - 1}
						<Button
							variant="link"
							size="sm"
							class="h-auto max-w-60 px-0 py-0.5"
							title={words}
							onclick={() => move(() => lookedThrough.goBackTo(i))}
							><span class="truncate leading-5">{words}</span></Button
						>
					{:else}
						<Breadcrumb.Page class="font-medium">{words}</Breadcrumb.Page>
					{/if}
				</Breadcrumb.Item>
			{/each}
		</Breadcrumb.List>
	</Breadcrumb.Root>
	{#key `${lookedThrough.here.id} ${tries}`}
		<svelte:boundary>
			{const all = $derived(await lookedThrough.listOf(lookedThrough.here))}
			{const fitting = $derived((wanted.trim() ? all?.filter(isWanted) : all) ?? [])}
			{#if all && all.length > SHORT}
				<SearchInput
					bind:value={wanted}
					label={t('holdings.narrow')}
					size="sm"
					onkeydown={(e: KeyboardEvent) => e.key === 'Enter' && e.preventDefault()}
				/>
			{/if}
			{#if all === null}
				<Alert.Root variant="warning" size="sm" live="polite">
					<Alert.Description>{t('holdings.away')}</Alert.Description>
				</Alert.Root>
				<Button variant="secondary" size="sm" class="self-start" onclick={() => move(() => tries++)}
					>{t('tryAgain')}</Button
				>
			{:else if fitting.length === 0}
				<p class="text-muted-foreground py-4 text-center text-sm" {@attach takeFocus} tabindex="-1">
					{all.length === 0 ? t('holdings.nothing') : t('holdings.none', { what: wanted.trim() })}
				</p>
			{:else}
				<ul
					class="border-border divide-border max-h-64 divide-y overflow-y-auto rounded-md border"
					aria-label={lookedThrough.here.name ?? 'Riksarkivet'}
					tabindex="-1"
					{@attach takeFocus}
				>
					{#each fitting.slice(0, MOST) as holding (holding.kind + holding.id)}
						<li>{@render row(holding)}</li>
					{/each}
				</ul>
				{#if fitting.length > MOST}
					<p class="text-muted-foreground text-xs">
						{t('holdings.more', { n: MOST, total: fitting.length })}
					</p>
				{/if}
			{/if}
			{#snippet pending()}
				<div class="flex flex-col gap-2" aria-busy="true">
					{#each { length: 5 }, i (i)}<Skeleton class="h-7 w-full" />{/each}
				</div>
			{/snippet}
		</svelte:boundary>
	{/key}
</div>

{#snippet row(holding: Holding)}
	<button
		type="button"
		class="hover:bg-accent focus-visible:ring-ring flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset disabled:opacity-60"
		disabled={opening !== null}
		data-holding={holding.id}
		onclick={() =>
			holding.kind === 'volume'
				? onopen(holding.id)
				: move(() => lookedThrough.goInto({ id: holding.id, name: holding.name }))}
	>
		{#if holding.kind === 'collection'}
			<Folder class="text-muted-foreground size-4 shrink-0" />
			<span class="min-w-0 flex-1">{holding.name}</span>
			<ChevronRight class="text-muted-foreground size-4 shrink-0" />
		{:else}
			{#if opening === holding.id}
				<Spinner size="sm" label={t('volume.opening.short')} />
			{:else}
				<BookOpen class="text-muted-foreground size-4 shrink-0" />
			{/if}
			<span class="min-w-0 flex-1">
				<span class="line-clamp-2">{nameOf(holding)}</span>
				{#if holding.note}<span class="text-muted-foreground line-clamp-2 text-xs"
						>{holding.note}</span
					>{/if}
			</span>
			<span class="text-muted-foreground shrink-0 text-xs tabular-nums"
				>{library.volume(holding.id) ? t('holdings.here') : holding.id}</span
			>
		{/if}
	</button>
{/snippet}
