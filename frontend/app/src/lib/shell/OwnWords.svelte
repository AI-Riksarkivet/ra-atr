<script lang="ts">
	// The words that are replaced in every text that a model reads, with the switch for it, and room for another one.
	import { tick } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Input } from '@ui-kit/core/input';
	import { Switch } from '@ui-kit/core/switch';
	import { ArrowRight, Trash2 } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { ownWords, type OwnWord } from '#lib/library/own-words.svelte.ts';
	import { typedAs } from '#lib/workspace/replacing.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const id = $props.id();
	let from = $state('');
	let to = $state('');
	let field = $state<HTMLElement | null>(null);
	const word = $derived({ from: typedAs(from), to: typedAs(to) });
	const canAdd = $derived(word.from !== '' && word.to !== '' && word.from !== word.to);

	function add(e: SubmitEvent): void {
		e.preventDefault();
		if (!canAdd) return;
		ownWords.add({ ...word, isCaseKept: false });
		from = to = '';
		field?.focus();
	}

	/** Its button is gone then: the keyboard goes on in the field. */
	async function remove(one: OwnWord): Promise<void> {
		ownWords.remove(one);
		await tick();
		field?.focus();
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="flex max-h-[80svh] max-w-lg flex-col gap-4 overflow-hidden" data-own-words>
		<div class="flex flex-col gap-1.5">
			<Dialog.Title>{t('own.open')}</Dialog.Title>
			<Dialog.Description>{t('own.about')}</Dialog.Description>
		</div>
		<label class="flex items-center justify-between gap-3 text-sm">
			{t('own.on.switch')}
			<Switch bind:checked={() => ownWords.isOn, (isOn) => (ownWords.isOn = isOn)} />
		</label>
		<form class="flex items-end gap-2" onsubmit={add}>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<label for="{id}-from" class="text-xs font-medium">{t('own.from')}</label>
				<Input
					bind:ref={field}
					id="{id}-from"
					bind:value={from}
					autocomplete="off"
					spellcheck={false}
				/>
			</div>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<label for="{id}-to" class="text-xs font-medium">{t('own.to')}</label>
				<Input id="{id}-to" bind:value={to} autocomplete="off" spellcheck={false} />
			</div>
			<Button type="submit" disabled={!canAdd}>{t('own.add')}</Button>
		</form>
		{#if ownWords.list.length > 0}
			<ul
				class={[
					'divide-border border-border min-h-0 divide-y overflow-y-auto rounded-lg border',
					!ownWords.isOn && 'text-muted-foreground',
				]}
			>
				{#each ownWords.list as one (`${one.from} ${one.isCaseKept}`)}
					<li class="flex items-center gap-2 py-1 pr-1 pl-3 text-sm">
						<span class="min-w-0 wrap-anywhere">{one.from}</span>
						<ArrowRight class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
						<span class="min-w-0 font-medium wrap-anywhere">{one.to}</span>
						{#if one.isCaseKept}
							<span class="text-muted-foreground shrink-0 text-xs">{t('own.case')}</span>
						{/if}
						<Button
							variant="ghost"
							size="icon-sm"
							class="ms-auto shrink-0"
							aria-label={t('own.remove', { from: one.from })}
							onclick={() => void remove(one)}
						>
							<Trash2 />
						</Button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-muted-foreground text-sm">{t('own.none')}</p>
		{/if}
	</Dialog.Content>
</Dialog.Root>
