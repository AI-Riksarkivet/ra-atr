<script lang="ts">
	// That something could not be read, and why: alone where no scan is open, and else over the one that is.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import type { Chat } from './chat.svelte.ts';
	import type { Asked, Session } from './session.svelte.ts';

	let {
		chat,
		session,
		asked,
		why,
		isOver = false,
	}: {
		chat: Chat;
		session: Session;
		/** What can be tried again. */
		asked: Asked | null;
		/** null: the chat brought no answer. */
		why: string | null;
		/** A scan is open. */
		isOver?: boolean;
	} = $props();

	const words = $derived(chat.words);
</script>

{#snippet again()}
	{#if asked}
		<Button variant="outline" size="sm" onclick={() => session.read(asked)} data-action="again"
			>{words.tryAgain}</Button
		>
	{/if}
{/snippet}

{#if isOver}
	<Alert.Root
		variant="destructive"
		size="sm"
		live="assertive"
		dismissible
		dismissLabel={words.close}
		onOpenChange={() => session.stop()}
		class="m-2 w-auto"
		data-failure
	>
		<Alert.Description class="flex flex-wrap items-center gap-x-3 gap-y-1.5 wrap-anywhere">
			<span class="min-w-40 flex-1">{why ?? words.noAnswer}</span>
			{@render again()}
		</Alert.Description>
	</Alert.Root>
{:else}
	<div
		class="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center"
		role="alert"
	>
		<div class="flex max-w-lg flex-col gap-1.5">
			<h1 class="text-base">{words.failed}</h1>
			<p class="text-muted-foreground text-sm text-pretty">{why ?? words.noAnswer}</p>
		</div>
		{#if chat.asks}
			<div class="flex flex-wrap justify-center gap-2">
				{@render again()}
				<Button variant="ghost" size="sm" onclick={() => session.restart()} data-action="another"
					>{words.another}</Button
				>
			</div>
		{/if}
	</div>
{/if}
