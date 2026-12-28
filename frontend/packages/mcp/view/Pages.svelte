<script lang="ts">
	// A scan that was read: the picture of one of its pages, and its text beside it. What a person chooses in either is
	// told to the chat's model, so that they can ask about it.
	import { onDestroy, untrack } from 'svelte';
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import {
		ChevronLeft,
		ChevronRight,
		Copy,
		ImageUp,
		Maximize2,
		MessageSquareQuote,
		Minimize2,
		X,
	} from '@lucide/svelte';
	import { classKey, kindName, kindsOn, pageText, type LineGroup } from '@ra-atr/document';
	import {
		foundOn,
		PageFocus,
		PageStage,
		pointedOutOn,
		type PageTarget,
	} from '@ra-atr/page-viewer';
	import { marksOf, MarksMenu, shownOn, turned } from '@ra-atr/page-viewer/light';
	import type { Reading, Wanted } from '../src/wire.ts';
	import type { Chat } from './chat.svelte.ts';
	import { choiceOf, type Selected } from './choice.ts';
	import { copy } from './copy.ts';
	import Failure from './Failure.svelte';
	import type { Look } from './look.svelte.ts';
	import Opening from './Opening.svelte';
	import { PagePictures } from './page-pictures.svelte.ts';
	import PageText from './PageText.svelte';
	import Save from './Save.svelte';
	import { queryOf } from '../src/reading.ts';
	import { Search } from './search.svelte.ts';
	import type { Asked, Session } from './session.svelte.ts';
	import { placeOf, showing } from './showing.ts';
	import type { Said, Steering } from './steering.ts';
	import { pointedAt, type Telling } from './telling.ts';
	import { unsureIn } from './unsure.ts';

	let {
		chat,
		session,
		telling,
		steering,
		look,
		asked,
		reading,
	}: {
		chat: Chat;
		session: Session;
		telling: Telling;
		steering: Steering;
		look: Look;
		asked: Asked | null;
		reading: Reading;
	} = $props();

	const words = $derived(chat.words);
	const volume = $derived(reading.scan.volume);
	const pictures = $derived(new PagePictures(reading, asked?.picture, chat));

	const search = $derived(new Search(pictures.pages, queryOf(asked?.find ?? [])));
	const [first] = untrack(() => search.finds);
	/** Which of its pages is open: at first the one with what was asked to be shown. */
	let open = $state(first?.page ?? 0);
	const read = $derived(reading.pages[open]!);
	const page = $derived(pictures.page(open));
	const focus = new PageFocus();
	let stage = $state<ReturnType<typeof PageStage>>();
	let text = $state<ReturnType<typeof PageText>>();

	// The other page of an opening after it: it is seen in small, and mostly opened next.
	$effect(() => {
		const { length } = reading.pages;
		void pictures.load(open).then(() => {
			for (let page = 0; page < length; page++) void pictures.load(page);
		});
	});
	onDestroy(() => pictures.close());

	const nameOf = (group: LineGroup): string =>
		group.blockClass ? kindName(classKey(group.blockClass), chat.locale) : group.name;

	const doubts = $derived(unsureIn(page.lines));
	const notes = $derived([
		...reading.notes,
		...(read.isComplete ? [] : [words.breaksOff]),
		...(page.lines.length === 0 ? [words.noText] : []),
		...(page.lines.length > 0 && page.groups.every(({ reader, rect }) => reader && !rect)
			? [words.placeless]
			: []),
	]);

	/** What was done, or could not be: for a moment, where it says else what has read the page. */
	let said = $state<string | null>(null);
	let sayTimer = 0;
	function say(what: string): void {
		said = what;
		clearTimeout(sayTimer);
		sayTimer = window.setTimeout(() => (said = null), 3000);
	}

	/** To a scan beside this one; what is searched for goes along. */
	function turnTo(scan: number | undefined): void {
		if (!volume || scan === undefined) return;
		void session.read({
			source: volume.id,
			scan,
			find: search.query ? [search.query] : undefined,
		});
	}

	const has = $derived(marksOf(page));

	/** What the chat's model points out: it is marked as if it had been searched for, until the person chooses something. */
	let pointedOut = $state.raw<PageTarget | null>(null);
	$effect(() => {
		if (focus.chosenLine !== null || focus.chosenGroup !== null) pointedOut = null;
	});
	const found = $derived([
		...foundOn(page, search.marked(open)),
		...(pointedOut ? pointedOutOn(page, pointedOut) : []),
	]);

	function openPage(next: number): void {
		focus.clear();
		pointedOut = null;
		ahead = null;
		open = next;
	}

	/** The picture that is on the stage. */
	let onStage = $state('');
	/** What comes into view as soon as the page's picture is there, and its words are laid on it. */
	let ahead = $state.raw<PageTarget | 'page' | null>(first ? placeOf(first) : null);
	const isThere = $derived(
		onStage !== '' && onStage === pictures.address(open) && pictures.isPlaced(open),
	);
	$effect(() => {
		if (!ahead || !isThere) return;
		const to = ahead;
		untrack(() => {
			ahead = null;
			if (to === 'page') return stage?.fit();
			stage?.follow(to);
			text?.show(to);
		});
	});
	/** What was searched for at the wish of the chat's model. */
	let itsQuery: string | null = null;

	/** What the chat's model wants shown: it is marked and gone to. The person's own choice stays, and is told as theirs. */
	function show(wanted: Wanted): Said {
		const next = showing(wanted, {
			reading,
			pages: pictures.pages,
			page: open,
			marks: look.marks,
		});
		if (typeof next === 'string') return { text: next, isError: true };
		const { page, query, at, marks: drawn, colour } = next;
		if (page !== open) openPage(page);
		const isPlace = at !== null && at !== 'page';
		if (query !== undefined) itsQuery = search.query = query;
		// What it had marked before goes with the next thing that it shows. What the person searches for stays.
		else if (isPlace && search.query === itsQuery) search.query = '';
		if (isPlace || query === '') pointedOut = isPlace && !at.word ? at : null;
		if (drawn) look.lend({ marks: drawn });
		if (colour) {
			const { of, ...its } = colour;
			const { areas, words: boxes, attention } = look.look;
			look.lend({
				look:
					of === 'areas'
						? { ...look.look, areas: { ...areas, ...its } }
						: { ...look.look, words: { ...boxes, ...its }, attention: { ...attention, ...its } },
			});
		}
		if (at) ahead = at;
		say(words.byAssistant);
		return { text: next.said };
	}
	onDestroy(untrack(() => steering).offer(show));

	function choose(target: PageTarget): void {
		focus.choose(target);
		stage?.follow(target);
	}

	function goTo(by: 1 | -1): void {
		const find = search.step(by, open);
		if (!find) return;
		if (find.page !== open) openPage(find.page);
		const [word] = find.words;
		choose({
			group: find.group,
			line: find.line,
			word: word === undefined ? null : { line: find.line, word },
		});
	}

	/** Text that is marked: it is meant before what was chosen. */
	let selected = $state.raw<Selected | null>(null);
	const choice = $derived(chat.tells ? choiceOf(page, focus, selected, words) : null);
	const hasPicture = $derived(chat.shows && !!choice?.area && pictures.address(open) !== '');

	$effect(() => {
		const [at, area] = [open, hasPicture ? choice?.area : null];
		telling.point(
			choice && pointedAt(reading, at, choice.said, area ? () => pictures.part(at, area) : null),
		);
	});
	onDestroy(() => telling.point(null));

	function letGo(): void {
		if (selected) getSelection()?.removeAllRanges();
		focus.choose(null);
		pointedOut = null;
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key !== 'Escape' || e.defaultPrevented || !(choice || pointedOut)) return;
		e.preventDefault();
		letGo();
	}}
/>

{#snippet tool(action: string, label: string, Icon: typeof Copy, act: () => void, isOff = false)}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={label}
		title={label}
		aria-disabled={isOff || undefined}
		onclick={act}
		data-action={action}><Icon /></Button
	>
{/snippet}

<header
	class="border-border flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b py-1 pr-2 pl-3"
>
	<!-- On a phone it has a row of its own: beside all the rest a letter would be left of it. -->
	<div class="flex min-w-0 flex-1 items-baseline gap-2 text-sm max-sm:basis-full max-sm:pt-1">
		{#if volume}
			<h1 class="truncate text-sm" title={volume.reference}>{volume.title}</h1>
			<span class="text-muted-foreground truncate text-xs max-sm:hidden"
				>{[volume.date, volume.reference].filter(Boolean).join(' · ')}</span
			>
		{:else}
			<h1 class="truncate text-sm">{reading.scan.name}</h1>
		{/if}
	</div>
	{#if volume}
		<div class="flex items-center">
			{const { before, after } = $derived(volume)}
			{#if chat.asks}
				{@render tool('before', words.before, ChevronLeft, () => turnTo(before), !before)}
			{/if}
			<span class="px-1 text-xs tabular-nums">{words.scanNumber(volume.scan)}</span>
			{#if chat.asks}
				{@render tool('after', words.after, ChevronRight, () => turnTo(after), !after)}
			{/if}
		</div>
	{/if}
	{#if read.side}
		<Opening {words} pages={reading.pages} {pictures} {open} onopen={openPage} />
	{/if}
	<div class="flex items-center max-sm:ml-auto">
		{#if chat.asks}{@render tool('another', words.another, ImageUp, () => session.restart())}{/if}
		{@render tool('copy', words.copy, Copy, async () => {
			say((await copy(pageText(page))) ? words.copied : words.notCopied);
		})}
		{#if chat.saves}
			<Save {chat} {pictures} name={reading.scan.name} onfailed={() => say(words.notSaved)} />
		{/if}
		{#if chat.mayBeFull}
			{@render tool(
				'full',
				chat.isFull ? words.smaller : words.larger,
				chat.isFull ? Minimize2 : Maximize2,
				() => void chat.toggleFull(),
			)}
		{/if}
	</div>
</header>

{#if session.shown.is === 'failure'}
	<Failure {chat} {session} asked={session.shown.asked} why={session.shown.why} isOver />
{/if}

<div class="flex min-h-0 flex-1 max-sm:flex-col">
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		<div class="border-border flex h-9 shrink-0 items-center border-b px-1">
			<MarksMenu
				locale={chat.locale}
				marks={look.marks}
				{has}
				found={kindsOn(page)}
				bind:look={look.look}
				bind:own={look.own}
				onturn={(one) => (look.marks = turned(look.marks, one))}
			/>
		</div>
		<div class="bg-background relative min-h-0 flex-1">
			<PageStage
				bind:this={stage}
				{page}
				picture={pictures.address(open)}
				error={pictures.hasFailed(open) ? words.noImage : null}
				{focus}
				shown={shownOn(look.marks, has)}
				look={look.look}
				{found}
				wording={words.stage}
				{nameOf}
				onretry={() => void pictures.load(open)}
				onshown={(picture) => (onStage = picture)}
			/>
		</div>
	</div>
	<div
		class="border-border flex min-h-0 min-w-0 flex-1 flex-col max-sm:border-t sm:max-w-[34rem] sm:border-l"
	>
		{#if notes.length > 0}
			<Alert.Root size="sm" class="m-3 mb-1 w-auto">
				<Alert.Description class="flex flex-col gap-1"
					>{#each notes as note (note)}<p>{note}</p>{/each}</Alert.Description
				>
			</Alert.Root>
		{/if}
		<PageText
			bind:this={text}
			{words}
			{page}
			{open}
			{focus}
			{pointedOut}
			look={look.look}
			{search}
			{nameOf}
			onchoose={choose}
			onselect={(marked) => (selected = marked)}
			onstep={goTo}
		/>
	</div>
</div>

<footer
	class="border-border text-muted-foreground flex h-7 shrink-0 items-center gap-3 border-t px-3 text-xs"
>
	<p class={['min-w-0 flex-1 truncate', choice && 'max-sm:hidden']} role="status">
		{#if said}
			<span class="text-foreground">{said}</span>
		{:else if pointedOut}
			<span class="text-foreground">{words.byAssistant}</span>
		{:else}
			{words.readBy(reading.model)}{#if page.lines.length > 0}, {doubts
					? words.unsure(doubts.some, doubts.all)
					: words.unknown}{/if}
		{/if}
	</p>
	{#if choice}
		<div class="text-foreground flex min-w-0 items-center gap-1.5" data-goes-along>
			<MessageSquareQuote class="text-primary size-3.5 shrink-0" aria-hidden="true" />
			<p class="truncate" role="status" title={words.aboutGoing(hasPicture)}>
				{words.goesAlong(choice.name)}
			</p>
			<Button
				variant="ghost"
				size="icon-xs"
				aria-label={words.letGo}
				title={words.letGo}
				onclick={letGo}
				data-action="let-go"><X /></Button
			>
		</div>
	{/if}
</footer>
