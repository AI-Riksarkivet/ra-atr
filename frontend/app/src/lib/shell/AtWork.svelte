<script lang="ts">
	// Nothing to be seen: while the app works on what a person waits for, the computer stays awake and the tab goes on
	// behind others, the window is not closed over something that would be lost without a question, and the log knows what
	// it was busy with should the browser end it.
	import { onMount, untrack } from 'svelte';
	import { askBeforeClosing } from '#lib/computer.ts';
	import { engine } from '#lib/engine/engine.svelte.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { log } from '#lib/log/log.svelte.ts';
	import { tellBrokenOff } from '#lib/log/tell-broken-off.ts';
	import { atWork } from './at-work.svelte.ts';
	import { awake, workOn } from './awake.svelte.ts';
	import { ask } from './question.svelte.ts';

	$effect(() => {
		if (atWork.isBusy) return workOn();
	});
	$effect(() => {
		if (atWork.isBusy && awake.wanted) return untrack(() => awake.hold());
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
