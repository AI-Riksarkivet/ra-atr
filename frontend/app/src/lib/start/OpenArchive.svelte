<script lang="ts">
	// A volume of the National Archives' or of another library's, by whatever a person has of it. It takes the place where files are dropped.
	import * as Alert from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Input } from '@ui-kit/core/input';
	import { Spinner } from '@ui-kit/core/spinner';
	import { t } from '#lib/i18n.svelte.ts';
	import { findToOpen, whyNotOpened, type FoundVolume } from '#lib/library/open-archive.ts';
	import ChoosePages from './ChoosePages.svelte';
	import { leadTo } from './open.ts';
	import { staysHere } from './still-here.ts';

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

	let opening = $state(false);
	/** What was found, while the person says how much of it they want. */
	let found = $state.raw<FoundVolume | null>(null);
	/** What is being looked for; anything else that comes was given up. */
	let asked = 0;
	let error = $state<string | null>(null);

	async function find(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const mine = ++asked;
		opening = true;
		error = null;
		const isHere = staysHere();
		try {
			const volume = await findToOpen(reference);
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
			if (mine === asked) opening = false;
		}
	}

	const openFound = (volume: FoundVolume, numbers?: ReadonlySet<number>): Promise<void> =>
		leadTo([volume.open(numbers)], true);

	function giveUp(): void {
		asked++;
		opening = false;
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
	<form class="flex flex-col gap-2" onsubmit={find} data-open-archive>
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
			<Button type="submit" disabled={!reference.trim() || opening}>
				{#if opening}<Spinner size="sm" label={t('volume.opening')} />{/if}
				{t('archive.open')}
			</Button>
			{#if opening}<Button variant="ghost" onclick={giveUp}>{t('cancel')}</Button>{/if}
		</div>
		<p id="{id}-how" class="text-muted-foreground text-xs">{t('archive.how')}</p>
		{#if error}
			<Alert.Root variant="destructive" size="sm" live="polite">
				<Alert.Description class="break-words">{error}</Alert.Description>
			</Alert.Root>
		{/if}
	</form>
{/if}
