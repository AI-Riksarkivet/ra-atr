<script lang="ts">
	// What was read, as a file: which pages, in which format, and a look at the file before it is saved.
	import { Alert, AlertDescription } from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Progress } from '@ui-kit/core/progress';
	import { Switch } from '@ui-kit/core/switch';
	import { cn } from '@ui-kit/core/utils';
	import { Copy, Download } from '@lucide/svelte';
	import {
		EXPORT_FORMATS,
		exportPages,
		hasContentFor,
		previewPage,
		type FormatId,
	} from '@ra-atr/document';
	import { amountOf } from '#lib/amounts.ts';
	import { copy } from '#lib/clipboard.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keep, recall } from '#lib/kept.ts';
	import { library, nameOfFile, type Volume } from '#lib/library/library.svelte.ts';
	import { note } from '#lib/log/note.ts';
	import { atWork } from '#lib/shell/at-work.svelte.ts';
	import { saveVolume } from '#lib/shell/volume-files.svelte.ts';
	import { saveFile } from '#lib/computer.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { pdfPicture, pdfWords, withoutPicture } from './pdf-pages.ts';

	let {
		open = $bindable(false),
		volume,
		page = null,
		chosen = [],
	}: {
		open?: boolean;
		volume: Volume;
		/** The page that is open. */
		page?: ImageDocument | null;
		/** Pages that were picked in the gallery. */
		chosen?: readonly ImageDocument[];
	} = $props();

	type Scope = 'page' | 'chosen' | 'volume';

	const group = $props.id();
	const FORMAT = 'ra-atr-export-format';
	const PREVIEW = 4000;

	const scopes = $derived([
		...(page ? [{ id: 'page' as const, pages: withText([page]) }] : []),
		...(chosen.length > 0 ? [{ id: 'chosen' as const, pages: withText(chosen) }] : []),
		...(volume.pages.length > 1 || !page
			? [{ id: 'volume' as const, pages: withText(volume.pages) }]
			: []),
	]);

	let picked = $state<Scope | null>(null);
	const scope = $derived(scopes.find(({ id }) => id === picked) ?? scopes[0]);
	const inScope = $derived(scope?.pages ?? []);

	let format = $state<FormatId>(rememberedFormat());
	const pages = $derived(open ? inScope.filter((each) => hasContentFor(each, format)) : []);
	let joined = $state(true);
	const about = $derived(EXPORT_FORMATS.find(({ id }) => id === format)!);
	const choosesJoin = $derived(pages.length > 1 && about.joins && !about.alwaysJoined);
	/** What the pages are called together, where they go into one file. */
	const together = $derived(choosesJoin && joined ? nameOfFile(volume) : undefined);

	const preview = $derived(pages[0] ? previewPage(pages[0], format, undefined, together) : null);

	let done = $state<number | null>(null);
	let error = $state<string | null>(null);
	/** The pages of the PDF just saved that have no picture. It is said until the dialog is closed. */
	let without = $derived.by((): readonly ImageDocument[] => {
		void open;
		return [];
	});

	/** Those that there is a text of: a page that is read again goes into the file with its former one. */
	function withText(some: readonly ImageDocument[]): ImageDocument[] {
		return some.flatMap((each) => {
			const finished = library.finished(each);
			return finished && finished.groups.length > 0 ? finished : [];
		});
	}

	function rememberedFormat(): FormatId {
		const kept = recall(FORMAT);
		return EXPORT_FORMATS.find(({ id }) => id === kept)?.id ?? 'txt';
	}

	async function save(): Promise<void> {
		keep(FORMAT, format);
		error = null;
		without = [];
		done = 0;
		const missing: ImageDocument[] = [];
		const facts = { format, pages: pages.length };
		const began = performance.now();
		try {
			const plain = pages.map((each) => $state.snapshot(each));
			const isSaved = await atWork.writing(async () => {
				const file = await exportPages(plain, {
					format,
					name: nameOfFile(volume),
					joined: together !== undefined,
					image: async (each) => {
						const page = each as ImageDocument;
						const picture = await pdfPicture(page.id);
						if (!picture) missing.push(page);
						return picture;
					},
					placed: (each) => pdfWords(each as ImageDocument),
					onPage: (n) => (done = n),
				});
				note('info', 'volume.export', 'Pages were exported', {
					facts: { ...facts, outcome: 'exported', missing: missing.length },
					took: performance.now() - began,
				});
				return saveFile(file);
			});
			if (!isSaved) return;
			without = missing;
			open = missing.length > 0;
		} catch (failure) {
			note('error', 'volume.export', 'Pages could not be exported', {
				facts: { ...facts, outcome: 'failed' },
				took: performance.now() - began,
				error: failure,
			});
			error = (failure as Error).message;
		} finally {
			done = null;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[92svh] max-w-4xl flex-col gap-0 overflow-hidden p-0"
		data-export
	>
		<div class="flex min-h-0 flex-col gap-5 overflow-y-auto p-7">
			<div class="flex flex-col gap-1.5">
				<Dialog.Title>{t('export.title')}</Dialog.Title>
				<Dialog.Description>
					{t('export.about')}
					{t('export.elsewhere')}
					<Button
						variant="link"
						class="h-auto p-0"
						onclick={() => {
							open = false;
							void saveVolume(volume);
						}}
						data-action="save-volume">{t('volume.save')}</Button
					>
				</Dialog.Description>
			</div>

			<fieldset class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
				<legend class="sr-only">{t('export.which')}</legend>
				{#each scopes as { id, pages: own } (id)}
					<label class="flex items-center gap-2 has-disabled:text-muted-foreground">
						<input
							type="radio"
							class="accent-primary size-4"
							name="{group}-scope"
							value={id}
							disabled={own.length === 0}
							checked={id === scope?.id}
							onchange={() => (picked = id)}
						/>
						{t(`export.scope.${id}`, { n: own.length, read: amountOf('volumes.read', own.length) })}
					</label>
				{/each}
			</fieldset>

			<div class="grid gap-5 md:grid-cols-[18rem_1fr]">
				<fieldset
					class="divide-border flex flex-col divide-y self-start overflow-hidden rounded-lg border"
				>
					<legend class="sr-only">{t('export.format')}</legend>
					{#each EXPORT_FORMATS as { id, extension } (id)}
						<label
							class={cn(
								'hover:bg-accent has-checked:bg-secondary cursor-pointer px-3 py-2 transition-colors duration-(--duration-fast)',
								'has-checked:shadow-[inset_2px_0_0_0_var(--primary)]',
								'has-focus-visible:ring-ring has-focus-visible:ring-2 has-focus-visible:ring-inset',
							)}
						>
							<input
								type="radio"
								class="sr-only"
								name="{group}-format"
								value={id}
								bind:group={format}
							/>
							<span class="flex items-baseline justify-between gap-2 text-sm">
								{t(`format.${id}`)}
								<span class="text-muted-foreground font-mono text-xs">{extension}</span>
							</span>
							<span class="text-muted-foreground block text-xs">{t(`format.${id}.about`)}</span>
						</label>
					{/each}
				</fieldset>

				<div
					class="bg-background relative flex min-h-64 min-w-0 flex-col overflow-hidden rounded-md border"
				>
					{#if preview !== null}
						<Button
							variant="ghost"
							size="icon-sm"
							class="absolute top-1.5 right-1.5 z-1"
							aria-label={t('export.copy')}
							onclick={() => copy({ text: preview })}><Copy /></Button
						>
						<!-- svelte-ignore a11y_no_noninteractive_tabindex (it is scrolled with the arrow keys) -->
						<pre
							class="focus-visible:ring-ring overflow-auto p-3 pr-10 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-inset max-md:max-h-[46svh] md:absolute md:inset-0"
							tabindex="0"
							role="region"
							aria-label={t('export.preview')}
							data-export-preview>{preview.slice(0, PREVIEW)}{preview.length > PREVIEW
								? '\n…'
								: ''}</pre>
					{:else}
						<p class="text-muted-foreground m-auto max-w-sm p-6 text-center text-sm">
							{inScope.length === 0
								? t('export.nothing')
								: pages.length === 0
									? t('export.tables.none')
									: t('export.pdf')}
						</p>
					{/if}
				</div>
			</div>
		</div>

		<!-- It stays in view, however much is scrolled over it: the formats alone are higher than a phone. -->
		<div class="border-border flex flex-col gap-3 border-t px-7 py-4">
			{#if error}
				<Alert variant="destructive" size="sm" live="polite">
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			{/if}
			{#if without.length > 0}
				<Alert variant="warning" size="sm" live="polite">
					<AlertDescription data-export-without>{withoutPicture(without)}</AlertDescription>
				</Alert>
			{/if}
			{#if done !== null && format === 'pdf' && pages.length > 1}
				<Progress value={(100 * done) / pages.length} aria-label={t('export.saving')} />
			{/if}
			<div class="flex flex-wrap items-center justify-end gap-3">
				{#if choosesJoin}
					<label class="mr-auto flex items-center gap-2.5 text-sm">
						<Switch bind:checked={joined} />{t('export.joined')}
					</label>
				{/if}
				<div class="flex gap-3">
					<Button variant="secondary" onclick={() => (open = false)}
						>{t(without.length > 0 ? 'close' : 'cancel')}</Button
					>
					<Button disabled={pages.length === 0 || done !== null} onclick={save} data-action="save">
						<Download data-icon="inline-start" />
						{done === null ? t('export.save') : t('export.saving')}
					</Button>
				</div>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
