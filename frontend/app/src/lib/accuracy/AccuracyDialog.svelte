<script lang="ts">
	// How much of what the models have read of a volume is wrong. What a person has chosen here outlasts the dialog: they
	// come back to it from one page after the other.
	import { Dialog } from '@ui-kit/core/dialog';
	import type { Volume } from '#lib/library/library.svelte.ts';
	import Accuracy from './Accuracy.svelte';
	import { Choice } from './choice.svelte.ts';

	let { open = $bindable(false), volume }: { open?: boolean; volume: Volume } = $props();

	const choice = $derived.by(() => {
		void volume;
		return new Choice();
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[92svh] max-w-4xl flex-col gap-0 overflow-hidden p-0"
		data-accuracy
	>
		<Accuracy {volume} {choice} onclose={() => (open = false)} />
	</Dialog.Content>
</Dialog.Root>
