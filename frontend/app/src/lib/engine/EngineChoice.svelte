<script lang="ts">
	// The choice of what reads: a model that runs in this browser, by the pages that it was made for, each with what it
	// takes on this computer; or a server with a graphics card of the person's own; or Claude.
	import { Badge } from '@ui-kit/core/badge';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import * as Tabs from '@ui-kit/core/tabs';
	import { cn } from '@ui-kit/core/utils';
	import { Check, ExternalLink } from '@lucide/svelte';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { megabytes } from '#lib/amounts.ts';
	import { bringIntoView } from '#lib/ui/into-view.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import Claude from './Claude.svelte';
	import { engine } from './engine.svelte.ts';
	import { ENGINES_BY_KIND, type BrowserEngine } from './engines.ts';
	import EngineState from './EngineState.svelte';
	import {
		adviceOn,
		computerInWords,
		paceInShort,
		paceInWords,
		verdictInWords,
	} from './fit-in-words.ts';
	import { aboutComputer, fitOf, verdictOn } from './fit.ts';
	import OwnServer from './OwnServer.svelte';
	import { reading } from './reading.svelte.ts';

	let {
		manages = true,
	}: {
		/** What is chosen can be started and removed here. False: what the person does next starts it. */
		manages?: boolean;
	} = $props();

	/** The mark of the choice, the model, how long it takes for a page, and how large it is to download. */
	const COLUMNS = 'grid grid-cols-[1rem_minmax(0,1fr)_6rem_8rem] gap-x-3 px-3';

	const name = $props.id();
	const locale = $derived(getLocale());
	const { computer } = $derived(engine);

	const PLACES = ['here', 'server', 'claude'] as const;
	type Place = (typeof PLACES)[number];
	/** Where the one is that reads. */
	const selected = $derived<Place>(
		engine.model ? 'here' : engine.id === 'claude' ? 'claude' : 'server',
	);
	/** Which part is on show: that one, until the person looks at another. */
	let where = $derived<Place>(selected);

	/** Pages that wait for a server which is away do not wait for it any longer. */
	function choose({ id }: BrowserEngine): void {
		if (reading.busy) reading.stop();
		engine.select(id);
	}
</script>

<div class="flex min-w-0 flex-col gap-4">
	<div class="flex flex-col gap-2">
		<!-- To look at another place is not to choose it: they are tabs with a line, and what reads is marked by itself. -->
		<Tabs.Root bind:value={() => where, (to) => (where = to as Place)}>
			<Tabs.List aria-label={t('engine.where')}>
				{#each PLACES as place (place)}
					<Tabs.Trigger value={place}>{t(`engine.where.${place}`)}</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</Tabs.Root>
		<p class="text-muted-foreground text-sm">
			{t(`engine.where.${where}.about`)}
		</p>
		{#if where !== selected}
			<p class="text-sm" data-selected-now>
				{t('engine.selected.now')}: <span class="font-medium">{engine.name}</span>,
				{t(`engine.where.${selected}`).toLowerCase()}
			</p>
		{/if}
	</div>

	{#if where === 'server'}
		<OwnServer />
	{:else if where === 'claude'}
		<Claude />
	{:else}
		<fieldset class="flex min-w-0 flex-col gap-4">
			<legend class="sr-only">{t('engine.title')}</legend>
			{#if computer}
				<div class="flex flex-col gap-2 text-sm">
					{#each aboutComputer(computer) as verdict (verdict)}
						{const advice = $derived(adviceOn(verdict))}
						<div class="flex items-start gap-2" data-computer={verdict}>
							<StatusMark tone={verdict === 'card' ? 'success' : 'warning'} class="mt-1.5" />
							<div class="flex min-w-0 flex-col gap-0.5 text-pretty">
								<p>{computerInWords(verdict, computer)}</p>
								{#if advice}<p class="text-muted-foreground text-xs">{advice}</p>{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
			{#each ENGINES_BY_KIND as { kind, models }, i (kind)}
				{const heading = $derived(`${name}-${kind}`)}
				<div class="flex flex-col gap-1.5" role="group" aria-labelledby={heading}>
					<div class={cn(COLUMNS, 'items-baseline')}>
						<h3
							id={heading}
							class={['text-sm font-medium', i === 0 ? 'col-span-2' : 'col-span-full']}
						>
							{t(`kind.${kind}`)}
						</h3>
						{#if i === 0}
							<!-- Each figure says it for itself to whoever does not see the columns. -->
							<span class="text-muted-foreground text-xs" aria-hidden="true"
								>{t('engine.time')}</span
							>
							<span class="text-muted-foreground text-xs" aria-hidden="true"
								>{t('engine.size')}</span
							>
						{/if}
					</div>
					<div class="divide-border flex flex-col divide-y overflow-hidden rounded-lg border">
						{#each models as model (model.id)}{@render choice(model)}{/each}
					</div>
				</div>
			{/each}
		</fieldset>
	{/if}
</div>

{#snippet choice(model: BrowserEngine)}
	{const isChosen = $derived(model.id === engine.id)}
	{const on = $derived(computer && fitOf(model, computer).on)}
	{const id = $derived(`${name}-${model.id}`)}
	<!-- What there is to do about the chosen one stands in its place, and not in its label. -->
	<div
		class={cn(
			'relative flex min-w-0 scroll-my-3 flex-col transition-[background-color,box-shadow] duration-(--duration-fast)',
			'has-checked:bg-secondary/70 has-checked:shadow-[inset_2px_0_0_0_var(--primary)]',
			'has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-inset',
		)}
		{@attach isChosen && bringIntoView}
	>
		<label
			class={cn(
				COLUMNS,
				'not-has-checked:hover:bg-accent/70 cursor-pointer gap-y-0.5 py-2.5',
				'has-disabled:text-muted-foreground has-disabled:cursor-default has-disabled:hover:bg-transparent',
			)}
		>
			<input
				type="radio"
				class="mt-0.5 size-4 outline-none"
				{name}
				value={model.id}
				disabled={on === null || !reading.mayChange}
				checked={isChosen}
				onchange={() => choose(model)}
				aria-labelledby="{id}-name"
				aria-describedby="{id}-costs {id}-about"
				data-engine-choice={model.id}
			/>
			<span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
				<span id="{id}-name" class="font-medium">{model.name[locale]}</span>
				{#if isChosen}<Badge variant="default" class="rounded-sm">{t('engine.selected')}</Badge
					>{/if}
				{#if model.isAdvised && on}<Badge variant="outline" class="rounded-sm"
						>{t('engine.advised')}</Badge
					>{/if}
			</span>
			<span
				id="{id}-costs"
				class="col-span-2 grid grid-cols-subgrid text-xs leading-5 tabular-nums"
			>
				{#if on === null}
					<span class="text-muted-foreground col-span-2">{t('fit.needsCard')}</span>
				{:else}
					<span class="flex items-center gap-1.5">
						{#if computer}
							{const verdict = $derived(verdictOn(model, computer))}
							<StatusMark size="sm" tone={verdict === 'card' ? 'success' : 'warning'} />
							<span
								{...tip(
									[verdictInWords(verdict, computer), paceInWords(model, computer)]
										.filter(Boolean)
										.join('. '),
								)}
								><span class="sr-only">{t('engine.time')}: </span>{paceInShort(
									model,
									computer,
								)}</span
							>
						{/if}
					</span>
					<span class="flex items-center gap-1">
						{#if engine.kept.has(model.id)}
							<Check class="size-3.5" />{t('engine.kept')}
						{:else}
							{const size = $derived(megabytes(model.megabytes, locale))}
							<span class="sr-only">{t('engine.size')}: </span>
							{engine.former.has(model.id) ? t('engine.former', { size }) : size}
						{/if}
					</span>
				{/if}
			</span>
			<span class="text-muted-foreground col-span-3 col-start-2 text-xs text-pretty">
				<span id="{id}-about">{model.about[locale]}</span>
				<a
					class="hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-0.5 rounded-xs whitespace-nowrap underline underline-offset-4 outline-none focus-visible:ring-2"
					href="https://huggingface.co/{model.repo}"
					target="_blank"
					rel="noreferrer"
					{...tip(t('engine.more.about'))}
					data-model-page
					>{t('engine.more')}<ExternalLink class="size-3" aria-hidden="true" /><span class="sr-only"
						>{` ${model.name[locale]}, ${t('opensNewTab')}`}</span
					></a
				>
			</span>
		</label>
		{#if isChosen && on}
			<div class="pr-3 pb-3 pl-10"><EngineState {manages} /></div>
		{/if}
	</div>
{/snippet}
