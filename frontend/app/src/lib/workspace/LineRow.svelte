<script lang="ts" module>
	/** How sure the model was of the line, in percent; null where it does not say, or a person has seen to it. */
	const sureOf = (line: Line): number | null =>
		line.confidence > 0 && !isSeen(line) && !line.failed ? Math.round(line.confidence * 100) : null;

	/** What stands in the place of a text that is not there. */
	const instead = ({ failed, complete }: Line): string =>
		t(failed ? 'line.failed' : complete ? 'line.empty' : 'line.unread');

	/** What a screen reader says of the row: what is seen of it, and in words what its marks stand for. */
	export function nameOfLine(line: Line, place: number): string {
		const sure = sureOf(line);
		return [
			// A pause between the cells of a row.
			line.text.split('\t').filter(Boolean).join('; ') || instead(line),
			sure !== null && t('line.is.sure', { n: sure }),
			stateOf(line) === 'unsure' && t('line.is.unsure'),
			line.edited && t('is.corrected'),
			line.checked && !line.edited && t('is.checked'),
			...taggedIn(line).map(({ kind, text }) => `${tagName(kind)}: ${text}`),
			t('line.is.number', { n: place }),
		]
			.filter(Boolean)
			.join(', ');
	}
</script>

<script lang="ts">
	// A line in the text beside the page: its text, and how sure the model was, or what a person did with it. Its number
	// stands in a margin, small and pale: it is no part of what is written on the page.
	import { Button } from '@ui-kit/core/button';
	import { Skeleton } from '@ui-kit/core/skeleton';
	import { StatusMark } from '@ui-kit/core/status-mark';
	import { cn } from '@ui-kit/core/utils';
	import { Check, Copy, Pencil, RotateCcw, TriangleAlert } from '@lucide/svelte';
	import { isHeading, isSeen, taggedIn } from '@ra-atr/document';
	import type { PageTarget } from '@ra-atr/page-viewer';
	import { copy } from '#lib/clipboard.ts';
	import { comesSoftly, lightsUp } from '#lib/ui/answer.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keyOf, PAGE_KEYS, type Key } from '#lib/keys.ts';
	import { edits } from '#lib/library/edits.svelte.ts';
	import { readBefore } from '#lib/library/table-rows.ts';
	import type { Line, LineGroup } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { checkOn } from './check-on.ts';
	import { correctedInWords } from './line-in-words.ts';
	import LineEditor from './LineEditor.svelte';
	import LineText from './LineText.svelte';
	import { tagName } from './tags.svelte.ts';
	import { stateOf } from './text-filter.ts';
	import type { TextView } from './text-view.svelte.ts';

	let {
		view,
		group,
		line,
		cells,
		selected,
		active,
		underWay,
		onfollow,
	}: {
		view: TextView;
		group: LineGroup;
		line: Line;
		/** How many cells it has, where it is a table's row. */
		cells: number | undefined;
		selected: boolean;
		/** Its controls can be tabbed to. */
		active: boolean;
		/** The page is being read: a line without a text yet will get one. */
		underWay: boolean;
		onfollow: (target: PageTarget | null) => void;
	} = $props();

	const hovered = $derived(view.focus.hoveredLine === line.id);
	const lineState = $derived(stateOf(line));
	const percent = $derived(sureOf(line));
	/** What the person can go back to. */
	const before = $derived(readBefore(line));
	const tabindex = $derived(active ? 0 : -1);
	/** One of its tools has the keyboard. */
	let isHeld = $state(false);
	/** Its tools are only made for a row that can show them: they would be half the work of opening a long page. */
	const hasTools = $derived(selected || hovered || isHeld);
	const isRow = $derived(cells !== undefined);
	/** A row of a wide table moves sideways between its number and its certainty, which stay in view. */
	const held = $derived(
		isRow && [
			'sticky z-1',
			selected
				? 'bg-accent'
				: hovered
					? 'bg-[color-mix(in_srgb,var(--accent)_50%,var(--card))]'
					: 'bg-card',
		],
	);
</script>

{#snippet tool(
	action: string,
	label: string,
	Icon: typeof Copy,
	act: (byKey: boolean) => void,
	{ key, about }: { key?: Key; about?: string } = {},
)}
	<Button
		variant="ghost"
		size="icon-xs"
		{tabindex}
		aria-label={label}
		aria-keyshortcuts={selected && key ? keyOf(key) : undefined}
		{...tip(about)}
		data-line-action={action}
		onclick={({ detail }: MouseEvent) => {
			// A press of a key is no click of the pointer's.
			act(detail === 0);
		}}><Icon /></Button
	>
{/snippet}

<div
	class={cn(
		'group/line flex',
		isRow ? 'border-border items-stretch border-b' : 'items-start gap-2',
		hovered && !selected && 'bg-accent/50 in-data-lit:bg-transparent',
	)}
	data-block={group.id}
	data-line={line.id}
	data-line-state={lineState ?? undefined}
	style:min-height={view.held?.line === line.id ? `${view.held.height}px` : undefined}
	onfocusin={() => (isHeld = true)}
	onfocusout={({ currentTarget, relatedTarget }) =>
		(isHeld = currentTarget.contains(relatedTarget as Node | null))}
	{@attach lightsUp(() => (line.edited || line.checked) && line.text)}
	{@attach lightsUp(
		() => edits.turned?.line === line.id && edits.turned.page === view.page.id && edits.turned,
	)}
>
	<!-- Drawn from the attribute, it is nothing that can be copied, or found by searching for a number. -->
	<span
		class={cn(
			'border-border min-w-7 shrink-0 self-stretch border-r py-1 pr-1.5 text-right font-mono text-[0.625rem] leading-6 tabular-nums before:content-[attr(data-number)]',
			selected || hovered ? 'text-muted-foreground' : 'text-muted-foreground/85',
			held && [held, 'left-0'],
		)}
		data-number={view.places.get(line.id)}
	></span>
	{#if view.editing === line.id}
		<LineEditor {view} group={group.id} {line} {cells} {onfollow} />
	{:else}
		<span
			class={cn(
				'flex-1 text-sm leading-6 whitespace-pre-wrap',
				isRow ? 'min-w-min' : 'min-w-0 py-1 wrap-anywhere',
				isHeading(group) && 'font-medium',
			)}
			data-line-text
			{@attach comesSoftly(
				() => line.text !== '',
				// The row is made anew when its region is read.
				() => underWay && !line.complete,
			)}
		>
			{#if line.text !== ''}
				<LineText {line} {view} {cells} columns={view.columnsOf(group.id)} />
			{:else if underWay && !line.complete && !line.failed}
				<Skeleton class="my-2 h-2.5 w-3/4" />
			{:else}
				<span class={line.failed ? 'text-destructive-ink' : 'text-muted-foreground'}
					>{instead(line)}</span
				>
			{/if}
		</span>
		<!-- A column as the numbers' is, under its own heading, with a line before it where there is anything in it. It is as
		     wide in every row, and has room for all the tools that a row can have: nothing moves when it is pointed at. What
		     it says stands as high as the first line of the text, and under the figure of the region. -->
		<span
			class={cn(
				'flex w-22 shrink-0 justify-end self-stretch *:h-8',
				(isRow || !view.missing) && 'border-border border-l',
				held && [held, 'right-0'],
			)}
		>
			<span
				class={cn(
					'flex items-center gap-1.5 pr-9 text-xs tabular-nums group-focus-within/line:hidden group-hover/line:hidden',
					selected && 'hidden',
				)}
			>
				{#if line.failed}
					<span {...tip(line.failed)}><TriangleAlert class="text-destructive-ink size-3.5" /></span>
				{:else if line.edited && lineState === 'corrected'}
					<span {...tip(correctedInWords(line))} class="p-1"><StatusMark tone="accent" /></span>
				{:else if line.checked}
					<span {...tip(t('line.checked'))} class="p-1"><StatusMark tone="success" /></span>
				{:else if percent !== null}
					<span
						class={[
							'inline-flex items-center gap-1.5',
							lineState === 'unsure' ? 'text-foreground' : 'text-muted-foreground',
						]}
						{...tip(
							line.edited
								? t(
										line.partly === 'listed'
											? 'line.listed.unsure'
											: line.partly
												? 'line.partly'
												: 'row.partly',
									)
								: [t('line.sure', { n: percent }), lineState === 'unsure' && t('line.sure.check')]
										.filter(Boolean)
										.join(' '),
						)}>{#if lineState === 'unsure'}<StatusMark tone="warning" />{/if}{percent} %</span
					>
				{/if}
			</span>
			{#if hasTools}
				<span
					class={cn(
						'hidden items-center pr-3 group-focus-within/line:flex group-hover/line:flex',
						selected && 'flex',
					)}
				>
					{#if lineState === 'unsure'}
						{@render tool(
							'check',
							t('line.check'),
							Check,
							(byKey) => {
								// The pointer stays where it is; the keyboard goes on to the next.
								if (!byKey) return edits.write(view.page, line, line.text);
								view.choose({ group: group.id, line: line.id });
								onfollow(checkOn(view));
							},
							// It stands where the figure did, and says what that means.
							{
								key: PAGE_KEYS.check,
								about: percent === null ? undefined : t('line.sure', { n: percent }),
							},
						)}
					{:else if before !== null}
						{const back = $derived(t('line.revert', { text: before }))}
						<!-- It stands where the line's mark did, and says what that stood for. -->
						{@render tool('revert', back, RotateCcw, () => edits.write(view.page, line, before), {
							about: `${correctedInWords(line)}. ${back}`,
						})}
					{/if}
					{@render tool('copy', t('line.copy'), Copy, () => copy({ text: line.text }))}
					{@render tool('edit', t('line.edit'), Pencil, () => view.edit(line.id), {
						key: PAGE_KEYS.edit,
					})}
				</span>
			{/if}
		</span>
	{/if}
</div>
