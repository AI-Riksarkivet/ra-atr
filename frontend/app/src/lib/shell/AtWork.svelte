<script lang="ts">
	// Nothing to be seen in the app: while it works on what a person waits for, the computer stays awake and the tab goes
	// on behind others, the window is not closed over something that would be lost without a question, whoever is in
	// another window hears of it when a reading has to wait for long and sees on the desktop app's icon how far it is, and
	// the log knows what it was busy with should the browser end it. Once nothing is read any more, the model leaves the
	// memory after a while.
	import { onMount, untrack } from 'svelte';
	import { askBeforeClosing } from '#lib/computer.ts';
	import { awayInWords } from '#lib/engine/away-in-words.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { log } from '#lib/log/log.svelte.ts';
	import { tellBrokenOff } from '#lib/log/tell-broken-off.ts';
	import { showProgress } from '#lib/notify.ts';
	import { atWork } from './at-work.svelte.ts';
	import { awake, workOn } from './awake.svelte.ts';
	import { bell } from './bell.svelte.ts';
	import { ask } from './question.svelte.ts';
	import { restAfterReading } from './rest.svelte.ts';

	$effect(() => {
		if (atWork.isBusy) return workOn();
	});
	$effect(() => {
		if (atWork.isBusy && awake.wanted) return untrack(() => awake.hold());
	});
	restAfterReading();

	/** What a reading waits for. */
	const absence = $derived(reading.busy ? (engine.absence ?? reading.picturesAway) : null);
	$effect(() => void showProgress?.(atWork.share, absence !== null));

	/** In milliseconds: what is back before that is not worth a word, as a server that is started anew. */
	const LONG = 5 * 60_000;
	$effect(() => {
		if (!absence) return;
		let hush = (): void => {};
		const waiting = setTimeout(() => {
			const { title, about: body } = awayInWords(absence === reading.picturesAway);
			hush = bell.ring({ title, body });
		}, LONG);
		return () => {
			clearTimeout(waiting);
			hush();
		};
	});

	/** A model on this computer that is being started or reads: it may be more than the computer has room for. */
	const model = $derived(engine.model?.name.en);
	const doing = $derived(
		engine.phase === 'loading'
			? 'load'
			: engine.phase === 'ready' && reading.pages.length > 0
				? 'read'
				: null,
	);
	$effect(() => {
		if (model && doing) return untrack(() => log.busyWith({ what: doing, engine: model }));
	});
	onMount(() => void tellBrokenOff());

	const asks = $derived(atWork.loss !== null);
	$effect(() => {
		if (!asks) return;
		return askBeforeClosing(async () => {
			const question = atWork.question();
			return !question || ask(question);
		});
	});
</script>
