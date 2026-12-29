<script lang="ts">
	// A word that is replaced in a volume: every place of it, as it stands on the page and in the text, and the page itself
	// where the person asks for it. Only what is selected is changed.
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ArrowLeft } from '@lucide/svelte';
	import { wordsWithin } from '@ra-atr/document';
	import { Button } from '@ui-kit/core/button';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import { Input } from '@ui-kit/core/input';
	import { amountOf, listOf } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { GALLERY_KEYS, keyIn, takesKeys } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { Near } from '#lib/ui/near.svelte.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { PageFacts } from '#lib/workspace/page-facts.svelte.ts';
	import {
		formsOf,
		hasCaseOf,
		isMeant,
		placesOf,
		placesWithin,
		replacementsFor,
		typedAs,
		whyNot,
		type Place,
	} from '#lib/workspace/replacing.ts';
	import { ALL_TEXT } from '#lib/workspace/text-filter.ts';
	import TurnBack from '#lib/workspace/TurnBack.svelte';
	import { find, type FoundPage } from './find.svelte.ts';
	import FoundOnPage from './FoundOnPage.svelte';
	import PlacesOnPage from './PlacesOnPage.svelte';
	import { replace } from './replace.svelte.ts';

	let { volume }: { volume: Volume } = $props();

	const id = $props.id();
	/** No more are shown, and only what is shown is changed: nobody looks through more at once. */
	const MOST = 2000;
	/** As many rows as fill the window are drawn at once, the others in the next frames. */
	const AT_ONCE = 30;
	/** Not at every letter of a word that is typed fast, in milliseconds. */
	const PAUSE = 120;

	let query = $state(untrack(() => find.query.trim()));
	$effect(() => {
		const now = find.query.trim();
		const timer = setTimeout(() => (query = now), PAUSE);
		return () => clearTimeout(timer);
	});

	/** By their ids, as text: it stays the same while pages of other volumes are read, and nothing is searched again. */
	const nowRead = $derived(
		JSON.stringify(volume.pages.flatMap((page) => (library.isRead(page) ? page.id : []))),
	);
	/** What is being read has no text that is whole. */
	const isBeingRead = $derived.by(() => {
		const ids: readonly string[] = JSON.parse(nowRead);
		return new Set(volume.pages.filter(({ id }) => ids.includes(id)));
	});
	const texts = $derived(volume.pages.map((page) => new PageFacts(page)));
	const found = $derived(
		query === ''
			? []
			: placesOf(
					texts.filter(({ page }) => !isBeingRead.has(page)),
					query,
				),
	);
	const rest = $derived(replace.rest?.volume === volume.id ? replace.rest : null);
	const asked = $derived.by(() => {
		const { kinds, states, tags } = find.only;
		const by = rest && replace.isRestKept ? rest : null;
		return placesWithin(found, { ...(by?.only ?? ALL_TEXT), kinds, states, tags }).filter(
			(place) =>
				(by?.pages?.has(place.page.id) ?? true) && (!replace.isCaseKept || hasCaseOf(place, query)),
		);
	});
	const places = $derived(asked.slice(0, MOST));

	const of = $derived(JSON.stringify([volume.id, query]));
	/** By their keys. What is found only later is not picked: nobody has seen it yet. */
	const meant = $derived.by((): ReadonlySet<string> => {
		void of;
		return new Set(untrack(() => found.filter(isMeant).map(({ key }) => key)));
	});
	const picked = $derived(replace.picks?.of === of ? replace.picks.keys : meant);
	const by = $derived(typedAs(replace.typed));

	const open = $derived(places.filter((place) => whyNot(place, query, by) === null));
	const chosen = $derived(open.filter(({ key }) => picked.has(key)));
	const onPages = $derived(new Set(chosen.map(({ page }) => page)).size);
	const forms = $derived(formsOf(open));
	const leftAlone = $derived(
		(['cut', 'cells'] as const)
			.map((why) => ({ why, n: places.filter((place) => place.leftAlone === why).length }))
			.filter(({ n }) => n > 0),
	);

	/** It begins on the page that the person came from. */
	const first = $derived(
		Math.max(
			0,
			places.findIndex(({ page }) => page.id === replace.from?.page),
		),
	);
	/** It begins anew with another word or filter: a common word after another would be drawn all at once. */
	let drawn = $derived.by(() => {
		void [of, find.only, rest, replace.isRestKept, replace.isCaseKept];
		return untrack(() => first) + AT_ONCE;
	});
	$effect(() => {
		if (drawn >= places.length) return;
		const frame = requestAnimationFrame(() => (drawn += AT_ONCE));
		return () => cancelAnimationFrame(frame);
	});
	const byPage = $derived([...Map.groupBy(places.slice(0, drawn), ({ page }) => page)]);
	const near = new Near('div');

	const shown = $derived(places.find(({ key }) => key === replace.shown) ?? places[first]);
	const beside = $derived.by((): FoundPage | null => {
		if (!shown) return null;
		const { page, source, group, line, range, text } = shown;
		return {
			page,
			volume,
			part: page,
			lines: () => [{ id: line, text, ranges: [range], places: [] }],
			finds: () => [{ group, line, range, words: wordsWithin(source, range) }],
			words: query,
		};
	});

	const back = $derived(edits.togetherIn(volume.id, 'undo'));
	const forth = $derived(edits.togetherIn(volume.id, 'redo'));

	/** Of these all, some or none: what a box over several says. */
	const howMany = (of: readonly Place[]): 'all' | 'some' | 'none' => {
		const n = of.filter(({ key }) => picked.has(key)).length;
		return n === 0 ? 'none' : n < of.length ? 'some' : 'all';
	};
	function pick(those: readonly Place[], isPicked: boolean): void {
		const keys = new Set(picked);
		for (const { key } of those)
			if (isPicked) keys.add(key);
			else keys.delete(key);
		replace.picks = { of, keys };
	}

	let list = $state<HTMLElement>();
	$effect(() => {
		const from = untrack(() => places[first]?.page.id);
		if (untrack(() => first) === 0) return;
		// What stands above it gets its height only as it is drawn: so more than once.
		let left = 4;
		let frame = requestAnimationFrame(function go() {
			const section = [...(list?.children ?? [])].find(
				(each) => (each as HTMLElement).dataset.scan === from,
			);
			if (section) bringIntoView(section, 'start');
			if (--left > 0) frame = requestAnimationFrame(go);
		});
		return () => cancelAnimationFrame(frame);
	});

	let field = $state<HTMLElement | null>(null);
	$effect(() => {
		// The word that is to be replaced comes first.
		if (untrack(() => query) !== '') untrack(() => field)?.focus();
	});

	async function make(): Promise<void> {
		if (chosen.length === 0 || !by) return;
		// What stays unpicked stays so, and what Undo brings back is as it was.
		replace.picks = { of, keys: picked };
		edits.replace(volume.id, replacementsFor(chosen, query, by));
		// The button can no longer be pressed.
		await tick();
		field?.focus();
	}

	/** With the arrows to the place beside, or to the one above or below, as they stand in the window. */
	function step(e: KeyboardEvent): void {
		const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!way || !list) return;
		const cards = [...list.querySelectorAll<HTMLElement>('[data-replace-place]')];
		const at = cards.findIndex((card) => card.contains(e.target as Node));
		if (at < 0) return;
		let to = at + way;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			const { offsetLeft: x } = cards[at];
			while (cards[to] && cards[to].offsetLeft !== x) to += way;
		}
		e.preventDefault();
		cards[to]?.querySelector<HTMLElement>('[role=checkbox], button')?.focus();
	}

	/** Its page beside the places. These stand in fewer columns then: the one that was pressed stays in sight. */
	async function showPage({ key }: Place): Promise<void> {
		replace.shown = key;
		replace.isPageOpen = true;
		await tick();
		const at = list?.querySelector('[data-replace-place][aria-current]');
		if (at) bringIntoView(at);
	}

	/** The keys go on at the place whose page it was. */
	async function hidePage(): Promise<void> {
		replace.isPageOpen = false;
		await tick();
		list?.querySelector<HTMLElement>('[data-action=replace-show][tabindex="0"]')?.focus();
	}

	/** Says whether there was anything to take back, or to make again. */
	function turn(how: 'undo' | 'redo'): boolean {
		const turned = how === 'undo' ? back : forth;
		if (turned) edits.turn(how, turned);
		return !!turned;
	}

	function onkeydown(e: KeyboardEvent): void {
		if (e.defaultPrevented || takesKeys(e.target)) return;
		const key = keyIn(GALLERY_KEYS, e);
		if ((key === 'undo' || key === 'redo') && turn(key)) e.preventDefault();
	}

	function leave(): void {
		const { from } = replace;
		replace.close();
		if (from) void goto(resolve(from.path));
	}

	const count = (n: number): string => n.toLocaleString(getLocale());

	/** Where one goes on from here: to what it was asked for from. */
	const backTo = $derived.by(() => {
		if (!replace.from) return 'close';
		return replace.from.page ? 'replace.back.page' : 'replace.back.volume';
	});
</script>

<svelte:window {onkeydown} />

{#snippet box(of: readonly Place[], label: string, what: string, about?: string)}
	{const now = $derived(howMany(of))}
	<label
		class={[
			'border-border hover:bg-control inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs',
			now !== 'none' && 'border-primary/75 bg-secondary text-secondary-foreground',
		]}
		data-replace-form={what}
	>
		<Checkbox
			bind:checked={() => howMany(of) === 'all', () => {}}
			bind:indeterminate={() => howMany(of) === 'some', () => {}}
			onclick={() => pick(of, howMany(of) !== 'all')}
			{...tip(about)}
		/>
		<span class="wrap-anywhere">{label}</span>
		<span class="tabular-nums">{count(of.length)}</span>
	</label>
{/snippet}

<section
	class="border-border flex w-80 shrink-0 flex-col border-r"
	aria-label={t('replace.in', { volume: titleOf(volume) })}
	data-replace
>
	<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
		<div class="flex items-center gap-2">
			<label for="{id}-by" class="min-w-0 truncate text-sm font-medium"
				>{t('replace.in', { volume: titleOf(volume) })}</label
			>
			<div class="ml-auto">
				<TurnBack canUndo={!!back} canRedo={!!forth} onturn={turn} />
			</div>
		</div>
		<Input
			bind:ref={field}
			id="{id}-by"
			bind:value={replace.typed}
			placeholder={t('replace.by')}
			autocomplete="off"
			spellcheck={false}
			{...tip(t('replace.how'))}
			data-replace-by
			onkeydown={(e: KeyboardEvent) => {
				if (e.key !== 'Enter' || e.isComposing) return;
				e.preventDefault();
				void make();
			}}
		/>
		<label class="inline-flex cursor-pointer items-center gap-1.5 self-start text-xs">
			<Checkbox
				bind:checked={replace.isCaseKept}
				{...tip(t('replace.case.how'))}
				data-replace-case
			/>{t('replace.case')}
		</label>
		{#if rest}
			<label class="inline-flex cursor-pointer items-center gap-1.5 self-start text-xs">
				<Checkbox bind:checked={replace.isRestKept} data-replace-filtered />{t('replace.filtered')}
			</label>
		{/if}
		{#if open.length > 0}
			<div role="group" aria-label={t('replace.pick.forms')} class="flex flex-wrap gap-1">
				{@render box(open, t('replace.all'), 'all')}
				{#if forms.length > 1}
					{#each forms as { how, places, such } (how)}
						{@render box(
							places,
							t(`replace.form.${how}`),
							how,
							how === 'word' ? undefined : t('replace.form.such', { words: such.join(', ') }),
						)}
					{/each}
				{/if}
			</div>
		{/if}
		{#if leftAlone.length > 0 || isBeingRead.size > 0 || asked.length > places.length}
			<ul class="text-xs" data-replace-notes>
				{#each leftAlone as { why, n } (why)}
					<li>{amountOf(`replace.${why}`, n)}</li>
				{/each}
				{#if isBeingRead.size > 0}
					<li>
						{amountOf('replace.reading', isBeingRead.size, {
							pages: listOf(Array.from(isBeingRead, numberOf)),
						})}
					</li>
				{/if}
				{#if asked.length > places.length}
					<li>{t('replace.most', { n: count(places.length), total: count(asked.length) })}</li>
				{/if}
			</ul>
		{/if}
	</div>

	<div class="border-border flex flex-col gap-2 border-t p-3">
		<p class="text-sm" aria-live="polite" data-replace-status>
			{#if query === ''}{:else if chosen.length === 0}
				<span class="font-medium"
					>{t(open.length > 0 ? 'replace.nothing' : 'replace.nothing.open')}</span
				>
			{:else}
				<span class="font-medium tabular-nums"
					>{chosen.length < open.length
						? t('replace.some', { n: count(chosen.length), total: count(open.length) })
						: amountOf('replace.every', open.length)}</span
				>
				<span class="text-muted-foreground"
					>{by ? amountOf('replace.on', onPages) : t('replace.missing')}</span
				>
			{/if}
		</p>
		<div class="flex flex-col-reverse gap-2">
			<Button variant="secondary" onclick={leave} data-action="replace-leave">
				{#if replace.from}<ArrowLeft data-icon="inline-start" />{/if}{t(backTo)}
			</Button>
			<Button disabled={chosen.length === 0 || !by} onclick={make} data-action="replace"
				>{chosen.length === 0 ? t('replace') : amountOf('replace.do', chosen.length)}</Button
			>
		</div>
	</div>
</section>
<section
	class={[
		'min-h-0 overflow-y-auto',
		replace.isPageOpen ? 'w-[21.5rem] shrink-0' : 'min-w-0 flex-1',
	]}
	aria-label={t('replace.pick')}
>
	{#if places.length === 0}
		<p class="text-muted-foreground p-3 text-sm">
			{t(query === '' ? 'replace.open.none' : 'replace.none')}
		</p>
	{/if}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div bind:this={list} onkeydown={step} data-replace-list>
		{#each byPage as [page, its] (page.id)}
			<section
				aria-label={t('page.number', { n: numberOf(page) })}
				data-scan={page.id}
				{@attach near.row}
			>
				<PlacesOnPage
					{page}
					places={its}
					isNear={near.isHere(page.id)}
					{query}
					{by}
					{picked}
					{shown}
					isPageOpen={replace.isPageOpen}
					onat={({ key }) => (replace.shown = key)}
					onshow={showPage}
					onpick={(place, isPicked) => pick([place], isPicked)}
				/>
			</section>
		{/each}
	</div>
</section>
{#if beside && replace.isPageOpen}
	<div class="border-border min-w-0 flex-1 border-l p-2">
		<FoundOnPage found={beside} onclose={hidePage} />
	</div>
{/if}
