<script lang="ts">
	// Where a person asks for a page: with a picture of their own, or by its name in the archive.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { ArrowLeft, ImageUp } from '@lucide/svelte';
	import { pictureIdIn } from '@ra-atr/reading';
	import type { Chat } from './chat.svelte.ts';
	import type { Asked } from './session.svelte.ts';

	let {
		chat,
		isOver,
		problem,
		onfile,
		onread,
		onback,
	}: {
		chat: Chat;
		/** A file is held over the app. */
		isOver: boolean;
		/** Why the last file was none. */
		problem: string | null;
		onfile: (file: File | undefined) => void;
		onread: (asked: Asked) => void;
		/** To the scan that is open behind this; null: none is. */
		onback: (() => void) | null;
	} = $props();

	const id = $props.id();
	const words = $derived(chat.words);

	let source = $state('');
	let number = $state('');
	/** An image ID may say itself which scan it is. */
	const named = $derived(pictureIdIn(source)?.page);
	const scan = $derived(named ?? (Number.parseInt(number, 10) || null));
</script>

<h1 class="sr-only">{words.title}</h1>
{#if chat.asks}
	<div class="flex flex-1 flex-col gap-4 p-4">
		{#if onback}
			<Button
				variant="ghost"
				size="sm"
				class="-mt-2 -mb-1 -ml-2 self-start"
				onclick={onback}
				data-action="back"><ArrowLeft />{words.back}</Button
			>
		{/if}
		<label
			class={[
				'border-field-line has-focus-visible:ring-ring flex min-h-44 flex-1 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-4 text-center has-focus-visible:ring-2',
				'hover:border-muted-foreground hover:bg-accent/40 transition-[border-color,background-color] duration-(--duration-base)',
				isOver && 'border-primary bg-primary/5 border-solid',
			]}
			data-drop
		>
			<ImageUp
				aria-hidden="true"
				strokeWidth={1.25}
				class={['size-7', isOver ? 'text-primary' : 'text-muted-foreground']}
			/>
			<span class="flex flex-col gap-1 text-balance">
				<span class="text-sm">{isOver ? words.dropping : words.drop}</span>
				<span class="text-muted-foreground text-xs">{words.kinds}</span>
			</span>
			<input
				type="file"
				class="sr-only"
				accept="image/jpeg,image/png,image/webp"
				onchange={({ currentTarget }) => {
					onfile(currentTarget.files?.[0]);
					// So that the same file can be chosen again.
					currentTarget.value = '';
				}}
			/>
		</label>
		{#if problem}
			<Alert.Root variant="destructive" size="sm" live="polite">
				<Alert.Description class="break-words">{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		<form
			class="flex flex-wrap items-center gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				if (scan) onread({ source: source.trim(), scan });
			}}
		>
			<label class="text-muted-foreground text-sm max-sm:basis-full" for="{id}-source"
				>{words.archive}</label
			>
			<Input
				id="{id}-source"
				bind:value={source}
				placeholder={words.reference}
				autocomplete="off"
				spellcheck={false}
				class="w-40 min-w-0 flex-1"
			/>
			<Input
				bind:value={() => (named === undefined ? number : `${named}`), (typed) => (number = typed)}
				readonly={named !== undefined}
				placeholder={words.scan}
				aria-label={words.scan}
				inputmode="numeric"
				autocomplete="off"
				class="w-20 tabular-nums"
			/>
			<Button type="submit" variant="secondary" disabled={!source.trim() || !scan}
				>{words.read}</Button
			>
		</form>
	</div>
{:else}
	<p class="text-muted-foreground m-auto max-w-md p-6 text-center text-sm text-balance">
		{words.askInChat}
	</p>
{/if}
