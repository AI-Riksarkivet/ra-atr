<script lang="ts">
	// Everybody, every place and all else that is tagged in a volume, by name, each with the pages that it stands on.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import * as Empty from '@ui-kit/core/empty';
	import { Download } from '@lucide/svelte';
	import { csvOf } from '@ra-atr/document';
	import { pagePath } from '#lib/addresses.ts';
	import { getLocale, t } from '#lib/i18n.svelte.ts';
	import { titleOf, type Volume } from '#lib/library/library.svelte.ts';
	import { opened } from '#lib/opened.ts';
	import { saveCsv } from '#lib/save-csv.ts';
	import { numberOf } from '#lib/scans/pages.ts';
	import { look } from './look.svelte.ts';
	import { tagIndex, type Mention } from './tag-index.ts';
	import TagMark from './TagMark.svelte';
	import { inTagOrder, tagName } from './tags.svelte.ts';

	let { open = $bindable(false), volume }: { open?: boolean; volume: Volume } = $props();

	const entries = $derived(open ? tagIndex(volume.pages, getLocale()) : []);
	const kinds = $derived(inTagOrder(entries.map(({ kind }) => kind)));
	/** The kind that is listed; null: all of them. */
	let asked = $state<string | null>(null);
	const only = $derived(asked !== null && kinds.includes(asked) ? asked : null);
	const shown = $derived(entries.filter(({ kind }) => only === null || kind === only));

	/** Whether the page has more than one of them: then the line is said too. */
	const isAlone = ({ page }: Mention, all: readonly Mention[]): boolean =>
		all.filter((other) => other.page === page).length === 1;

	function show(e: MouseEvent, { page, group, line, words: [word] }: Mention): void {
		// Into a tab of its own, as any link.
		if (e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		open = false;
		look.led = { page: page.id, target: { group, line, word: { line, word } } };
		void goto(resolve(pagePath(page)), { replace: opened.volumeId === volume.id });
	}

	const save = (): Promise<void> =>
		saveCsv(
			`${titleOf(volume)} ${t('tags').toLowerCase()}`,
			csvOf([
				[
					t('tags.column.kind'),
					t('tags.column.name'),
					t('tags.column.page'),
					t('tags.column.line'),
				],
				...shown.flatMap(({ kind, name, mentions }) =>
					mentions.map(({ page, number }) => [tagName(kind), name, numberOf(page), number]),
				),
			]),
			// The person has been told already.
		).catch(() => undefined);
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[85svh] max-w-2xl flex-col gap-0 overflow-hidden p-0"
		data-tag-index
	>
		<div class="flex flex-col gap-1 px-5 pt-5 pb-3">
			<Dialog.Title>{t('tags.index.title')}</Dialog.Title>
			<Dialog.Description>{titleOf(volume)}</Dialog.Description>
		</div>
		{#if entries.length === 0}
			<Empty.Root size="sm" class="pb-8">
				<Empty.Header>
					<Empty.Title>{t('tags.none')}</Empty.Title>
					<Empty.Description>{t('tags.none.how')}</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{:else}
			<div class="flex flex-wrap items-center gap-1 px-5 pb-3">
				<div role="group" aria-label={t('tags.index.only')} class="flex flex-wrap gap-1">
					{#each [null, ...kinds] as kind (kind)}
						<button
							type="button"
							aria-pressed={only === kind}
							class="border-border text-foreground hover:bg-control aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:border-primary/75 focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-xs whitespace-nowrap outline-none focus-visible:ring-2"
							onclick={() => (asked = kind)}
							data-tag-only={kind ?? 'all'}
						>
							{#if kind}<TagMark {kind} />{tagName(kind)}{:else}{t('tags.index.all')}{/if}
							<span class="tabular-nums"
								>{kind
									? entries.filter((entry) => entry.kind === kind).length
									: entries.length}</span
							>
						</button>
					{/each}
				</div>
				<Button variant="ghost" size="sm" class="ml-auto" onclick={save} data-action="tags-save"
					><Download data-icon="inline-start" />{t('tags.index.save')}</Button
				>
			</div>
			<ul class="border-border min-h-0 flex-1 overflow-y-auto border-t pt-1 pb-3 text-sm">
				{#each shown as { kind, name, mentions } (`${kind}\n${name}`)}
					<li
						class="flex items-baseline gap-2 px-5 py-1.5 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]"
						data-tag-entry
					>
						<TagMark {kind} />
						<span class="min-w-0 flex-1 wrap-anywhere"
							>{name}<span class="sr-only">, {tagName(kind)}</span></span
						>
						<span class="flex max-w-3/5 flex-wrap justify-end gap-x-3 gap-y-1">
							{#each mentions as mention, i (i)}
								{const n = $derived(numberOf(mention.page))}
								<a
									class="text-primary focus-visible:ring-ring rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2"
									href={resolve(pagePath(mention.page))}
									onclick={(e) => show(e, mention)}
									>{isAlone(mention, mentions)
										? t('tags.at.page', { n })
										: t('tags.at.line', { n, line: mention.number })}</a
								>
							{/each}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="border-border flex justify-end border-t px-5 py-3">
			<Button variant="secondary" onclick={() => (open = false)}>{t('close')}</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
