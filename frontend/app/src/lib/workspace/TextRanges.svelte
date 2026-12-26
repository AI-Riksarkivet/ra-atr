<script lang="ts" module>
	import type { Range } from '#lib/ui/range-filter/index.ts';

	/** The two measures of a text that it is filtered by: a line of it, or a page. */
	export interface Measures<T> {
		/** How sure the model was, in percent. */
		certainty: T;
		/** In characters. */
		length: T;
	}
</script>

<script lang="ts">
	// How sure the model was and how long the text is, each as a range over the spread of what there is.
	import { amountOf } from '#lib/amounts.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { isOpen, RangeFilter, scaleFor } from '#lib/ui/range-filter/index.ts';

	let {
		of,
		missing,
		spread,
		ranges = $bindable(),
	}: {
		/** What is measured. */
		of: 'line' | 'page';
		/** Why none of them says how sure the model was; null where one does. */
		missing: 'unread' | 'notSent' | null;
		/** What each measures; one that is not known is left out. */
		spread: Measures<readonly number[]>;
		ranges: Measures<Range>;
	} = $props();

	const PERCENT = { from: 0, to: 100, step: 5 };
	const lengths = $derived(scaleFor(spread.length, ranges.length));

	const number = (n: number): string => n.toLocaleString(getLocale());

	function say(what: keyof Measures<Range>, { from, to }: Range): string {
		if (from === null && to === null) return t('filter.any');
		if (to === null) return t(`filter.${what}.from`, { from: number(from!) });
		if (from === null) return t(`filter.${what}.under`, { to: number(to) });
		// The last length that lies in the range.
		const last = what === 'length' ? to - 1 : to;
		return t(`filter.${what}.between`, { from: number(from), to: number(last) });
	}

	const count = (n: number): string => amountOf(of === 'line' ? 'lines' : 'pages', n);

	const sayEnd = (end: keyof Range): string => t(end === 'from' ? 'filter.lower' : 'filter.upper');
</script>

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
	/>
{/if}
<RangeFilter
	label={t(`filter.${of}.length`)}
	values={spread.length}
	scale={lengths}
	range={ranges.length}
	onRangeChange={(length) => (ranges = { ...ranges, length })}
	say={(range) => say('length', range)}
	{sayEnd}
	sayCount={(n, range) => `${say('length', range)}: ${count(n)}`}
/>
