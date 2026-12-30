<script lang="ts" module>
	import type { Range } from '#lib/ui/range-filter/index.ts';

	/** The measures of a text that it is filtered by: a line of it, or a page. */
	export interface Measures<T> {
		/** How sure the model was, in percent. */
		certainty: T;
		/** In characters. */
		length: T;
		/** How many lines the model was unsure of that nobody has seen to; of a page only. */
		unsure?: T;
		/** How many regions there are; of a page only. */
		regions?: T;
	}
	/** Those that are counted on a page, and what one of them is called. */
	const COUNTED = { unsure: 'lines', regions: 'regions' } as const;
</script>

<script lang="ts" generics="Ranges extends Measures<Range>">
	// How sure the model was and how long the text is, and of a page how many unsure lines and regions it has: each as a range over the spread of what there is.
	import { amountOf } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { isOpen, RangeFilter, scaleFor } from '#lib/ui/range-filter/index.ts';
	import { OPEN } from '#lib/ui/range-filter/range.ts';

	let {
		of,
		missing,
		spread,
		whole = spread,
		ranges = $bindable(),
		tall = false,
	}: {
		/** What is measured. */
		of: 'line' | 'page';
		/** Why none of them says how sure the model was; null where one does. */
		missing: 'unread' | 'notSent' | null;
		/** What each measures; one that is not known is left out. */
		spread: Measures<readonly number[]>;
		/** The same of all there is, whatever is searched for: an axis stays as long as it is. */
		whole?: Measures<readonly number[]>;
		ranges: Ranges;
		/** There is room for higher bars, and for the figures at the ends of each axis. */
		tall?: boolean;
	} = $props();

	const PERCENT = { from: 0, to: 100, step: 5 };
	const lengths = $derived(scaleFor(whole.length, ranges.length));

	const number = (n: number): string => n.toLocaleString(getLocale());

	function say(what: keyof Measures<Range>, { from, to }: Range): string {
		if (from === null && to === null) return t('filter.any');
		if (to === null) return t(`filter.${what}.from`, { from: number(from!) });
		if (from === null) return t(`filter.${what}.under`, { to: number(to) });
		// The last one that lies in the range.
		const last = what === 'certainty' ? to : to - 1;
		if ((what === 'unsure' || what === 'regions') && from === last)
			return amountOf(COUNTED[what], from);
		return t(`filter.${what}.between`, { from: number(from), to: number(last) });
	}

	const count = (n: number): string => amountOf(of === 'line' ? 'lines' : 'pages', n);

	const sayEnd = (end: keyof Range): string => t(end === 'from' ? 'filter.lower' : 'filter.upper');
</script>

{#snippet counted(what: keyof typeof COUNTED)}
	{const values = $derived(spread[what])}
	{const asked = $derived(ranges[what] ?? OPEN)}
	{#if values}
		<RangeFilter
			label={t(`filter.page.${what}`)}
			{values}
			scale={scaleFor(whole[what] ?? values, asked)}
			range={asked}
			onRangeChange={(range) => (ranges = { ...ranges, [what]: range })}
			say={(range) => say(what, range)}
			{sayEnd}
			sayCount={(n, range) => `${say(what, range)}: ${count(n)}`}
			sayAt={tall ? number : undefined}
		/>
	{/if}
{/snippet}

{#if missing && isOpen(ranges.certainty)}
	<div class="flex min-w-0 flex-col gap-1.5 text-xs">
		<span>{t(`filter.${of}.certainty`)}</span>
		<span class="text-muted-foreground text-pretty">{t(`filter.certainty.${missing}`)}</span>
	</div>
{:else}
	<RangeFilter
		label={t(`filter.${of}.certainty`)}
		about={t(`filter.${of}.certainty.about`)}
		values={spread.certainty}
		scale={PERCENT}
		range={ranges.certainty}
		onRangeChange={(certainty) => (ranges = { ...ranges, certainty })}
		say={(range) => say('certainty', range)}
		{sayEnd}
		sayCount={(n, range) => `${say('certainty', range)}: ${count(n)}`}
		sayAt={tall ? (n) => `${n} %` : undefined}
	/>
{/if}
{#if !missing || !isOpen(ranges.unsure ?? OPEN)}{@render counted('unsure')}{/if}
<RangeFilter
	label={t(`filter.${of}.length`)}
	values={spread.length}
	scale={lengths}
	range={ranges.length}
	onRangeChange={(length) => (ranges = { ...ranges, length })}
	say={(range) => say('length', range)}
	{sayEnd}
	sayCount={(n, range) => `${say('length', range)}: ${count(n)}`}
	sayAt={tall ? number : undefined}
/>
{@render counted('regions')}
