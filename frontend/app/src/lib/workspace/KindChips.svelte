<script lang="ts">
	// The kinds of region that were found, on one line: each a tile in its colour on the page, with how many there are of
	// it, and its name as long as there is room for all of them. Pointing at one says what it is; a press asks for it
	// alone, or with others. Under a finger, which cannot point, the ones that are asked for have their names on.
	import { byKind } from '@ra-atr/document';
	import { KindMark } from '@ra-atr/page-viewer/light';
	import { kindName } from '#lib/block-names.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { look } from './look.svelte.ts';

	let {
		found,
		asked = $bindable(),
		always = [],
		label,
		count,
		onpoint,
	}: {
		/** How many there are of each kind, by `classKey`. */
		found: ReadonlyMap<string, number>;
		/** Only these are asked for; none is named: every kind. */
		asked: readonly string[];
		/** These stand here also where there is none of them. */
		always?: readonly string[];
		/** What a press on one does. */
		label: string;
		/** So many of what is counted, in words. */
		count: (n: number) => string;
		/** One is pointed at, or none any more. */
		onpoint?: (kind: string | null) => void;
	} = $props();

	const kinds = $derived([...new Set([...always, ...found.keys(), ...asked])].toSorted(byKind));

	let width = $state(0);
	/** What a chip takes without its name, and what a letter of that takes at most, in pixels. */
	const BARE = 58;
	const LETTER = 7;
	const named = $derived(
		kinds.reduce((sum, kind) => sum + BARE + LETTER * kindName(kind).length, 0) <= width,
	);

	const press = (kind: string): void => {
		asked = asked.includes(kind) ? asked.filter((each) => each !== kind) : [...asked, kind];
	};

	function said(kind: string): string {
		const about = { kind: kindName(kind), n: count(found.get(kind) ?? 0) };
		return t(look.markLook.areas.hidden.includes(kind) ? 'kinds.said.hidden' : 'kinds.said', about);
	}
</script>

<div
	bind:clientWidth={width}
	role="group"
	aria-label={label}
	class="flex min-w-0 flex-wrap gap-1 text-xs"
	data-kinds
>
	{#each kinds as kind (kind)}
		<button
			type="button"
			aria-pressed={asked.includes(kind)}
			aria-label={said(kind)}
			disabled={!found.get(kind) && !asked.includes(kind)}
			class="disabled:pointer-events-none disabled:opacity-50 group/kind border-border text-foreground hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:border-primary/75 border focus-visible:ring-ring flex h-7 min-w-7 items-center gap-1.5 rounded-sm px-1.5 whitespace-nowrap outline-none select-none focus-visible:ring-2"
			data-kind={kind || 'region'}
			onclick={() => press(kind)}
			onpointerenter={() => onpoint?.(kind)}
			onpointerleave={() => onpoint?.(null)}
			onfocus={() => onpoint?.(kind)}
			onblur={() => onpoint?.(null)}
		>
			<KindMark {kind} areas={look.markLook.areas} />
			<span class={['hidden', named ? 'inline' : 'pointer-coarse:group-aria-pressed/kind:inline']}
				>{kindName(kind)}</span
			>
			<span class="tabular-nums">{found.get(kind) ?? 0}</span>
		</button>
	{/each}
</div>
