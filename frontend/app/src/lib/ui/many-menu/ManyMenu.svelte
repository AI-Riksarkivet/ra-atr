<script lang="ts" generics="Value extends string">
	// A choice of several, in the room of one button: that says what is chosen, and opens a list with a tick for each.
	// Where nothing chosen means all, the list begins with that.
	import type { Snippet } from 'svelte';
	import { Button } from '@ui-kit/core/button';
	import { Checkbox } from '@ui-kit/core/checkbox';
	import * as Popover from '@ui-kit/core/popover';
	import { ChevronDown } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import { CHOSEN } from '#lib/ui/chosen.ts';
	import { inShort, type Choice } from './choices.ts';

	let {
		label,
		choices,
		chosen = $bindable(),
		all,
		about,
		disabled = false,
		wide = false,
		mark,
		beside,
		foot,
		onpoint,
		...rest
	}: {
		/** What is chosen here. */
		label: string;
		choices: readonly Choice<Value>[];
		chosen: readonly Value[];
		/** What it means that none is chosen; without it, none is none. */
		all?: string;
		/** Said in the list, above everything. */
		about?: string;
		disabled?: boolean;
		/** Its button is as wide as the place that it stands in. */
		wide?: boolean;
		/** Before a name: its colour. */
		mark?: Snippet<[value: Value]>;
		/** At the end of a row. */
		beside?: Snippet<[value: Value]>;
		/** Under them all. */
		foot?: Snippet;
		/** One is pointed at, or none any more. */
		onpoint?: (value: Value | null) => void;
		/** For the tests, and to find it by. */
		'data-many'?: string;
	} = $props();

	const isAll = $derived(all !== undefined && chosen.length === 0);
	const names = $derived(
		choices.filter(({ value }) => chosen.includes(value)).map(({ name }) => name),
	);
	const said = $derived(names.length > 0 ? inShort(names) : t(all ? 'many.all' : 'many.none'));

	const turn = (value: Value): void => {
		chosen = chosen.includes(value) ? chosen.filter((each) => each !== value) : [...chosen, value];
	};

	/** The arrows go from row to row. */
	function onkeydown(e: KeyboardEvent): void {
		const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!by || e.target instanceof HTMLInputElement) return;
		const rows = [
			...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
				'[role=checkbox]:not(:disabled)',
			),
		];
		const next = rows[rows.indexOf(e.target as HTMLElement) + by];
		if (!next) return;
		e.preventDefault();
		next.focus();
	}
</script>

{#snippet row(name: string, on: boolean, onturn: () => void, choice?: Choice<Value>)}
	{const isOff = $derived(choice?.count === 0 && !on)}
	<div
		class={['flex items-center rounded-sm', isOff ? 'opacity-50' : 'hover:bg-accent']}
		role="presentation"
		onpointerenter={() => choice && onpoint?.(choice.value)}
		onpointerleave={() => choice && onpoint?.(null)}
	>
		<label
			class={[
				'flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 whitespace-nowrap',
				!isOff && 'cursor-pointer',
			]}
		>
			<Checkbox
				bind:checked={() => on, onturn}
				disabled={isOff}
				data-choice={choice?.value ?? 'all'}
			/>
			{#if choice && mark}{@render mark(choice.value)}{/if}
			<span class="min-w-0 flex-1 truncate">{name}</span>
			{#if choice?.count !== undefined}<span class="text-muted-foreground pl-3 text-xs tabular-nums"
					>{choice.count}</span
				>{/if}
		</label>
		{#if choice && beside}{@render beside(choice.value)}{/if}
	</div>
{/snippet}

<Popover.Root onOpenChange={(isOpen) => !isOpen && onpoint?.(null)}>
	<Popover.Trigger {disabled}>
		{#snippet child({ props })}
			<Button
				{...props}
				{...rest}
				variant="secondary"
				size="sm"
				class={[
					'min-w-0 shrink font-normal',
					wide && 'w-full justify-between',
					all !== undefined && !isAll && CHOSEN,
				]}
				aria-label={t('many.said', { label, said })}
			>
				<span class="min-w-0 truncate"
					><span class="opacity-75">{label}:</span> <span class="font-medium">{said}</span></span
				>
				<ChevronDown class="-mx-0.5 opacity-70" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content align="start" class="w-auto max-w-72 min-w-52 p-1 text-sm" aria-label={label}>
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions (its rows have the keyboard) -->
		<div role="group" aria-label={label} class="flex flex-col" {onkeydown} data-choices>
			{#if about}<p class="text-muted-foreground px-2 pt-1.5 pb-1 text-xs">{about}</p>{/if}
			{#if all !== undefined}
				{@render row(all, isAll, () => (chosen = []))}
				<div class="bg-border mx-2 my-1 h-px" role="presentation"></div>
			{:else if choices.length > 1}
				{const isEvery = $derived(choices.every(({ value }) => chosen.includes(value)))}
				{@render row(
					t('many.every'),
					isEvery,
					() => (chosen = isEvery ? [] : choices.map(({ value }) => value)),
				)}
				<div class="bg-border mx-2 my-1 h-px" role="presentation"></div>
			{/if}
			{#each choices as choice (choice.value)}
				{@render row(choice.name, chosen.includes(choice.value), () => turn(choice.value), choice)}
			{/each}
		</div>
		{#if foot}{@render foot()}{/if}
	</Popover.Content>
</Popover.Root>
