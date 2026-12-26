<script lang="ts">
	// The app in the chat: a page that was read, with its text beside it, and a place to hand in another.
	import { Spinner } from '@ui-kit/core/spinner';
	import type { Chat } from './chat.svelte.ts';
	import Failure from './Failure.svelte';
	import Pages from './Pages.svelte';
	import { handedIn } from './pictures.ts';
	import { Look } from './look.svelte.ts';
	import type { Session } from './session.svelte.ts';
	import type { Steering } from './steering.ts';
	import type { Telling } from './telling.ts';
	import Start from './Start.svelte';
	import Waiting from './Waiting.svelte';

	let {
		chat,
		session,
		telling,
		steering,
	}: { chat: Chat; session: Session; telling: Telling; steering: Steering } = $props();

	const words = $derived(chat.words);
	const shown = $derived(session.shown);
	const last = $derived(session.last);

	const look = new Look();

	/** In pixels: a page and its text beside each other, without the chat going out of sight. */
	const HEIGHT = 560;
	const height = $derived(
		chat.mostHeight === null ? '100dvh' : `${Math.min(HEIGHT, chat.mostHeight)}px`,
	);

	/** Without a page there is no need for so much of the chat. */
	const isSmall = $derived(!last && (shown.is === 'start' || shown.is === 'failure'));

	/**
	 * A long chat can have many readers in it. One that has been out of sight for so long asks no more what it is to show,
	 * until it comes into sight again.
	 */
	const OUT_OF_SIGHT_MS = 10 * 60_000;
	function whileSeen(app: HTMLElement): () => void {
		let timer = 0;
		const observer = new IntersectionObserver((entries) => {
			clearTimeout(timer);
			if (entries.at(-1)?.isIntersecting) steering.start();
			else timer = window.setTimeout(() => steering.stop(), OUT_OF_SIGHT_MS);
		});
		observer.observe(app);
		return () => {
			clearTimeout(timer);
			observer.disconnect();
		};
	}

	/** The scan that is open is asked for something else, or the next is being read: that lies over it. */
	const isCovered = $derived(shown.is === 'start' || shown.is === 'reading');
	let scan = $state<HTMLElement>();
	/** The button that had the keyboard last: it has it again when the cover goes, if need be on the next scan. */
	let held: string | undefined;
	$effect(() => {
		void last;
		// Who writes in the chat meanwhile goes on writing there.
		if (isCovered || !held || !document.hasFocus() || document.activeElement !== document.body)
			return;
		scan?.querySelector<HTMLElement>(`[data-action="${held}"]`)?.focus({ preventScroll: true });
	});

	/** What lies over the scan that is open, or stands alone where none is. */
	const over = $derived([
		'flex flex-col',
		last ? 'bg-card absolute inset-0 z-40' : 'min-h-0 flex-1',
	]);

	/** Over the app, or over something in it: each has its own enter and leave. */
	let depth = $state(0);
	let problem = $state<string | null>(null);

	async function take(file: File | undefined): Promise<void> {
		if (!file || !chat.asks) return;
		problem = null;
		const picture = await handedIn(file);
		if (picture) return session.read({ source: picture.name, picture });
		const why = words.noPicture(file.name);
		if (last && shown.is !== 'start') return session.refuse(why);
		problem = why;
		session.restart();
	}
</script>

<svelte:window
	onpaste={(e) => void take(e.clipboardData?.files[0])}
	ondragenter={(e) => {
		if (!chat.asks) return;
		e.preventDefault();
		depth++;
	}}
	ondragover={(e) => chat.asks && e.preventDefault()}
	ondragleave={() => (depth = Math.max(0, depth - 1))}
	ondrop={(e) => {
		e.preventDefault();
		depth = 0;
		void take(e.dataTransfer?.files[0]);
	}}
/>

<main
	class="bg-card text-foreground relative flex flex-col overflow-hidden"
	style:height={isSmall ? undefined : height}
	style:min-height={isSmall && chat.mostHeight === null ? '100dvh' : undefined}
	style:padding={chat.insets &&
		`${chat.insets.top}px ${chat.insets.right}px ${chat.insets.bottom}px ${chat.insets.left}px`}
	data-shown={shown.is}
	{@attach whileSeen}
>
	{#if last}
		<!-- It stays as it is while another is asked for or read, and is still there if nothing comes of that. -->
		<div
			bind:this={scan}
			class="flex min-h-0 flex-1 flex-col"
			inert={isCovered}
			onfocusin={({ target }) => {
				held = (target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
			}}
		>
			{#key last.reading}
				<Pages
					{chat}
					{session}
					{telling}
					{steering}
					{look}
					asked={last.asked}
					reading={last.reading}
				/>
			{/key}
		</div>
	{/if}
	{#if shown.is === 'waiting'}
		<div class="grid flex-1 place-items-center"><Spinner label={words.reading} /></div>
	{:else if shown.is === 'start'}
		<div class={over}>
			<Start
				{chat}
				isOver={depth > 0}
				{problem}
				onfile={take}
				onread={(asked) => session.read(asked)}
				onback={last && (() => session.stop())}
			/>
		</div>
	{:else if shown.is === 'reading'}
		<div class={over}>
			<Waiting {chat} asked={shown.asked} news={shown.news} onstop={() => session.stop()} />
		</div>
	{:else if shown.is === 'failure' && !last}
		<Failure {chat} {session} asked={shown.asked} why={shown.why} />
	{/if}
	{#if depth > 0 && shown.is !== 'start'}
		<p
			class="border-primary bg-card/95 absolute inset-2 z-50 grid place-items-center rounded-lg border-2 border-dashed text-sm"
		>
			{words.dropping}
		</p>
	{/if}
</main>
