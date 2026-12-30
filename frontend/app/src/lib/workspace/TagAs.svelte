<script lang="ts">
	// What the chosen words name: one kind of a list, that the keys have by its number, or a kind of the person's own.
	import { Button } from '@ui-kit/core/button';
	import { Kbd } from '@ui-kit/core/kbd';
	import * as Popover from '@ui-kit/core/popover';
	import { Check, ChevronDown } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import OwnKindForm from './OwnKindForm.svelte';
	import TagMark from './TagMark.svelte';
	import { tagName } from './tags.svelte.ts';

	let {
		kinds,
		isTagged,
		onpress,
		onown,
		open = $bindable(false),
	}: {
		kinds: readonly string[];
		isTagged: (kind: string) => boolean;
		onpress: (kind: string) => void;
		/** Another kind was written. */
		onown: (kind: string) => void;
		open?: boolean;
	} = $props();

	/** What had the keyboard before the list: the text, where the button was pressed with the mouse. */
	let before: Element | null = null;

	const chosen = $derived(kinds.filter(isTagged));

	/** The arrows go from row to row. */
	function onkeydown(e: KeyboardEvent): void {
		const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!by) return;
		const rows = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
		e.preventDefault();
		rows[rows.indexOf(e.target as HTMLButtonElement) + by]?.focus();
	}
</script>

<!-- It goes at once: while it is there, no other words can be drawn over. -->
<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="secondary"
				size="sm"
				class="min-w-0 shrink font-normal"
				data-action="tag-as"
			>
				{#if chosen.length > 0}
					<span class="opacity-75">{t('tags.as')}:</span>
					{#each chosen as kind (kind)}<TagMark {kind} /><span class="truncate font-medium"
						>{tagName(kind)}</span
					>{/each}
				{:else}
					{t('tags.as')}…
				{/if}
				<ChevronDown class="-mx-0.5 opacity-70" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		class="w-auto max-w-72 min-w-52 p-1 text-sm data-[state=closed]:animate-none"
		aria-label={t('tags.as')}
		data-tag-as
		onOpenAutoFocus={() => (before = document.activeElement)}
		onCloseAutoFocus={(e) => {
			if (!(before instanceof HTMLElement) || before === document.body) return;
			e.preventDefault();
			before.focus({ preventScroll: true });
		}}
	>
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its rows have the keyboard) -->
		<div role="group" aria-label={t('tags.as')} class="flex flex-col" {onkeydown}>
			{#each kinds as kind, i (kind)}
				{const isOn = $derived(isTagged(kind))}
				<button
					type="button"
					class="hover:bg-accent focus-visible:bg-accent flex items-center gap-2 rounded-sm px-2 py-1.5 text-left whitespace-nowrap outline-none"
					aria-pressed={isOn}
					aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
					onclick={() => {
						// It is still there for a moment after a press, and would take the next one, too.
						if (!open) return;
						open = false;
						onpress(kind);
					}}
					data-tag-kind={kind}
				>
					<Check class={['size-4 shrink-0', !isOn && 'invisible']} />
					<TagMark {kind} /><span class="min-w-0 flex-1 truncate">{tagName(kind)}</span>
					{#if i < 9}<Kbd aria-hidden="true">{i + 1}</Kbd>{/if}
				</button>
			{/each}
		</div>
		<div class="border-border mt-1 flex flex-col gap-1.5 border-t p-2 text-xs">
			<span class="font-medium">{t('tags.kind.own')}</span>
			<OwnKindForm
				onadd={(kind) => {
					open = false;
					onown(kind);
				}}
			/>
		</div>
	</Popover.Content>
</Popover.Root>
