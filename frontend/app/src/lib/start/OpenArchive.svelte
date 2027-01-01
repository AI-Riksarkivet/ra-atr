<script lang="ts">
	// A volume of the National Archives' or of another library's, by whatever a person has of it. It takes the place where files are dropped.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Landmark } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { findToOpen, whyNotOpened, type FoundVolume } from '#lib/library/open-archive.ts';
	import ChoosePages from './ChoosePages.svelte';
	import { lookedThrough } from './looked-through.svelte.ts';
	import LookThrough from './LookThrough.svelte';
	import { leadTo } from './open.ts';
	import { staysHere } from './still-here.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';

	let {
		reference = $bindable(),
		onleave,
	}: {
		reference: string;
		/** The person has nothing of the archive's after all. */
		onleave: () => void;
	} = $props();

	const id = $props.id();
	/** So many pages are quicker looked at than chosen from. */
	const FEW = 10;

	/** What is being opened, as it was asked for. */
	let opening = $state<string | null>(null);
	/** What was found, while the person says how much of it they want. */
	let found = $state.raw<FoundVolume | null>(null);
	const lookWords = $derived(t(lookedThrough.isOpen ? 'holdings.close' : 'holdings.open'));
	/** What is being looked for; anything else that comes was given up. */
	let asked = 0;
	let error = $state<string | null>(null);

	async function find(text: string): Promise<void> {
		const mine = ++asked;
		opening = text;
		error = null;
		const isHere = staysHere();
		try {
			const volume = await findToOpen(text);
			if (mine !== asked) return;
			const rest = volume.pages.length - volume.here.size;
			// The address of a page leads to that page.
			if (volume.page || !volume.mayBePart || rest === 0 || volume.pages.length <= FEW)
				await leadTo([volume.open()], isHere(), volume.page);
			// Whoever has gone on with something else is not asked anything there.
			else if (isHere()) found = volume;
		} catch (failure) {
			if (mine === asked) error = whyNotOpened(failure);
		} finally {
			if (mine === asked) opening = null;
		}
	}

	const openFound = (volume: FoundVolume, numbers?: ReadonlySet<number>): Promise<void> =>
		leadTo([volume.open(numbers)], true);

	function giveUp(): void {
		asked++;
		opening = null;
		found = null;
	}
</script>

{#if found}
	<ChoosePages
		{found}
		onopen={(numbers) => found && void openFound(found, numbers)}
		oncancel={giveUp}
	/>
{:else}
	<form
		class="flex flex-col gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void find(reference);
		}}
		data-open-archive
	>
		<div class="flex items-center gap-2">
			<label class="sr-only" for="{id}-reference">{t('archive.title')}</label>
			<Input
				id="{id}-reference"
				bind:value={reference}
				placeholder={t('archive.such')}
				aria-describedby="{id}-how"
				autocomplete="off"
				spellcheck={false}
				class="min-w-0 flex-1"
				onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && onleave()}
				{@attach (field: HTMLElement) => field.focus()}
			/>
			<WaitButton
				type="submit"
				disabled={!reference.trim()}
				isWaiting={opening !== null}
				waits={t('volume.opening.short')}>{t('archive.open')}</WaitButton
			>
			{#if opening !== null}<Button variant="secondary" onclick={giveUp}>{t('cancel')}</Button>{/if}
		</div>
		<p id="{id}-how" class="text-muted-foreground text-xs">{t('archive.how')}</p>
		{#if error}
			<Alert.Root variant="destructive" size="sm" live="polite">
				<Alert.Description class="break-words">{error}</Alert.Description>
			</Alert.Root>
		{/if}
	</form>
	<div class="mt-1 flex flex-col gap-2">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
			<Button
				variant="secondary"
				size="sm"
				aria-expanded={lookedThrough.isOpen}
				onclick={() => (lookedThrough.isOpen = !lookedThrough.isOpen)}
				data-action="look-through"><Landmark data-icon="inline-start" />{lookWords}</Button
			>
			{#if !lookedThrough.isOpen}
				<p class="text-muted-foreground min-w-60 flex-1 text-xs">{t('holdings.about')}</p>
			{/if}
		</div>
		{#if lookedThrough.isOpen}
			<LookThrough {opening} onopen={(id) => void find(id)} />
		{/if}
	</div>
{/if}
