<script lang="ts">
	// What was read, as a file: which pages, in which format, and a look at the file before it is saved.
	import { Alert, AlertDescription } from '@ui-kit/core/alert';
	import { Button } from '@ui-kit/core/button';
	import { Dialog } from '@ui-kit/core/dialog';
	import { Progress } from '@ui-kit/core/progress';
	import { Switch } from '@ui-kit/core/switch';
	import { cn } from '@ui-kit/core/utils';
	import { Download, Printer } from '@lucide/svelte';
	import {
		EXPORT_FORMATS,
		hasContentFor,
		hasCutWords,
		hasPictures as showsPictures,
		type FormatId,
	} from '@ra-atr/document';
	import { amountOf } from '#lib/amounts.ts';
	import { reading } from '#lib/engine/reading.svelte.ts';
	import { t } from '#lib/i18n.svelte.ts';
	import { keep, recall } from '#lib/kept.ts';
	import { keyOf, PAGE_KEYS } from '#lib/keys.ts';
	import { library, nameOfFile, type Volume } from '#lib/library/library.svelte.ts';
	import { saveVolume } from '#lib/shell/volume-files.svelte.ts';
	import type { ImageDocument } from '#lib/types.ts';
	import { tip } from '#lib/ui/tips/index.ts';
	import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';
	import { readInPart, whatIsShown, withoutPicture } from './export-in-words.ts';
	import ExportPreview from './ExportPreview.svelte';
	import { readAndSave, savePages, withText } from './save-pages.svelte.ts';
	import WaitButton from '#lib/ui/WaitButton.svelte';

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
	const WHOLE_WORDS = 'ra-atr-export-whole-words';
	const NO_PICTURES = 'ra-atr-export-no-pictures';

	const scopes = $derived([
		...(page ? [{ id: 'page' as const, given: [page], pages: withText([page]) }] : []),
		...(chosen.length > 0
			? [{ id: 'chosen' as const, given: chosen, pages: withText(chosen) }]
			: []),
		...(volume.pages.length > 1 || !page
			? [{ id: 'volume' as const, given: volume.pages, pages: withText(volume.pages) }]
			: []),
	]);

	let format = $state<FormatId>(rememberedFormat());
	let picked = $state<Scope | null>(null);
	const scope = $derived(scopes.find(({ id }) => id === picked) ?? scopes[0]);
	const inScope = $derived(scope?.pages ?? []);
	/** Pages that were picked are read, covers and all. */
	const isPicked = $derived(scope?.id !== 'volume');
	/** Nobody has checked a page yet that is only read now, and such lines are none to train a model on. */
	const unread = $derived(
		open && scope && format !== 'training' ? reading.unread(scope.given, isPicked).length : 0,
	);
	/** Where nothing is read yet there is nothing else to save. */
	const hasNone = $derived(inScope.length === 0);
	// Of that alone: each page that is read meanwhile would take back what the person chose.
	let wantsReading = $derived(open && hasNone);
	const readsFirst = $derived(wantsReading && unread > 0);
	const saves = $derived(readsFirst ? 'export.readAndSave' : 'export.save');

	let formats = $state<HTMLElement>();
	const pages = $derived(open ? inScope.filter((each) => hasContentFor(each, format)) : []);
	/** Said of all of them, in any format: what was not read of a page may be its table. */
	const partly = $derived(open ? readInPart(inScope) : null);
	/** The page that the file is shown with: the first, or for a file that is all about tables the first with one. */
	const shown = $derived(
		(format === 'xlsx' && pages.find((each) => hasContentFor(each, 'tables'))) || pages[0],
	);
	let joined = $state(true);
	const { joins, alwaysJoined, joinsWords, cutouts, hasPictures, placesLines } = $derived(
		EXPORT_FORMATS.find(({ id }) => id === format)!,
	);
	const choosesJoin = $derived(
		(readsFirst ? (scope?.given.length ?? 0) : pages.length) > 1 && joins && !alwaysJoined,
	);
	let wholeWords = $state(recall(WHOLE_WORDS) !== null);
	/** Of pages that are still to be read nobody knows yet whether they have any. */
	const choosesWords = $derived(joinsWords && (readsFirst || pages.some(hasCutWords)));
	let withPictures = $state(recall(NO_PICTURES) === null);
	const choosesPictures = $derived(
		cutouts !== null && (readsFirst || pages.some(showsPictures)) ? cutouts : null,
	);
	const pictures = $derived(choosesPictures !== null && withPictures);
	/** What the pages are called together, where they go into one file. */
	const together = $derived(choosesJoin && joined ? nameOfFile(volume) : undefined);
	/** A PDF is not shown, only told of. */
	const shownOf = $derived(
		shown && format !== 'pdf'
			? whatIsShown(shown, pages, alwaysJoined || together !== undefined)
			: null,
	);

	// The file says where the lines stand, and it is shown with what it will have: a page that nobody has looked at yet
	// has its words found first.
	$effect(() => {
		const own = placesLines && shown && library.page(shown.id);
		if (own) void wordPlaces.place(own);
	});

	let done = $state<number | null>(null);
	let error = $state<string | null>(null);
	/** The pages of the file just saved that have no picture. It is said until the dialog is closed. */
	let without = $derived.by((): readonly ImageDocument[] => {
		void open;
		return [];
	});

	function rememberedFormat(): FormatId {
		const kept = recall(FORMAT);
		return (EXPORT_FORMATS.find(({ id }) => id === kept) ?? EXPORT_FORMATS[0]!).id;
	}

	async function save(): Promise<void> {
		keep(FORMAT, format);
		if (choosesWords) keep(WHOLE_WORDS, wholeWords ? 'yes' : undefined);
		if (choosesPictures) keep(NO_PICTURES, withPictures ? undefined : 'yes');
		const wanted = { volume, format, joined, wholeWords, pictures };
		if (readsFirst) {
			open = false;
			return readAndSave(scope?.given ?? [], wanted, isPicked);
		}
		error = null;
		without = [];
		done = 0;
		try {
			const missing = await savePages(pages, wanted, (n) => (done = n));
			if (!missing) return;
			without = missing;
			open = missing.length > 0;
		} catch (failure) {
			error = (failure as Error).message;
		} finally {
			done = null;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[92svh] max-w-4xl flex-col gap-0 overflow-hidden p-0"
		onOpenAutoFocus={(e) => {
			// To the format, and not to the first button, which saves the whole volume.
			e.preventDefault();
			formats?.querySelector<HTMLInputElement>(':checked')?.focus();
		}}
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
				{#each scopes as { id, given, pages: own } (id)}
					<label class="flex items-center gap-2 has-disabled:text-muted-foreground">
						<input
							type="radio"
							class="size-4"
							name="{group}-scope"
							value={id}
							disabled={own.length === 0 && reading.unread(given, id !== 'volume').length === 0}
							checked={id === scope?.id}
							onchange={() => (picked = id)}
						/>
						{t(`export.scope.${id === 'volume' && readsFirst ? 'all' : id}`, {
							n: own.length + (id === scope?.id && readsFirst ? unread : 0),
							read: amountOf('volumes.read', own.length),
						})}
					</label>
				{/each}
			</fieldset>

			<div class="grid gap-5 md:grid-cols-[15rem_1fr]">
				<fieldset
					class="flex flex-col self-start overflow-hidden rounded-lg border"
					bind:this={formats}
					data-tip-side="right"
				>
					<legend class="sr-only">{t('export.format')}</legend>
					{#each EXPORT_FORMATS as { id, extension, use }, i (id)}
						<label
							class={cn(
								'hover:bg-accent has-checked:bg-secondary flex cursor-pointer items-baseline justify-between gap-2 px-3 py-1.5 text-sm transition-colors duration-(--duration-fast)',
								'has-checked:shadow-[inset_2px_0_0_0_var(--primary)]',
								'has-focus-visible:ring-ring has-focus-visible:ring-2 has-focus-visible:ring-inset',
								i > 0 && use !== EXPORT_FORMATS[i - 1]!.use && 'border-t',
							)}
						>
							<input
								type="radio"
								class="sr-only"
								name="{group}-format"
								value={id}
								aria-describedby={id === format ? `${group}-about` : undefined}
								{...tip(id === format ? null : t(`format.${id}.about`))}
								bind:group={format}
							/>
							{t(`format.${id}`)}
							<span class="text-muted-foreground font-mono text-xs">{extension}</span>
						</label>
					{/each}
				</fieldset>

				<div class="flex min-w-0 flex-col gap-2">
					<p id="{group}-about" class="text-muted-foreground text-sm">
						{t(`format.${format}.about`)}
					</p>
					{#if choosesWords}
						<label
							class="flex items-center gap-2.5 self-start text-sm"
							{...tip(t('export.wholeWords.about'))}
						>
							<Switch bind:checked={wholeWords} />{t('export.wholeWords')}
						</label>
					{/if}
					{#if choosesPictures}
						<label
							class="flex items-center gap-2.5 self-start text-sm"
							{...tip(t(`export.pictures.about.${choosesPictures}`))}
						>
							<Switch bind:checked={withPictures} />{t('export.pictures')}
						</label>
					{/if}
					{#if shown}
						<ExportPreview page={shown} {format} {together} {wholeWords} {pictures} />
						{#if shownOf}
							<p class="text-muted-foreground text-xs" data-export-shown>{shownOf}</p>
						{/if}
					{:else}
						<p class="text-muted-foreground m-auto max-w-sm p-6 text-center text-sm">
							{t(
								readsFirst
									? 'export.shown.later'
									: inScope.length === 0
										? 'export.nothing'
										: format === 'training'
											? 'export.training.none'
											: 'export.tables.none',
							)}
						</p>
					{/if}
				</div>
			</div>
		</div>

		<!-- It stays in view, however much is scrolled over it. -->
		<div class="border-border flex flex-col gap-3 border-t px-7 py-4">
			{#if error}
				<Alert variant="destructive" size="sm" live="polite">
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			{/if}
			{#if without.length > 0}
				<Alert variant="warning" size="sm" live="polite">
					<AlertDescription data-export-without>{withoutPicture(without, format)}</AlertDescription>
				</Alert>
			{:else if partly}
				<Alert variant="warning" size="sm" live="polite">
					<AlertDescription data-export-partly>{partly}</AlertDescription>
				</Alert>
			{/if}
			{#if done !== null && (hasPictures || pictures || placesLines) && pages.length > 1}
				<Progress value={(100 * done) / pages.length} aria-label={t('export.saving')} />
			{/if}
			<div class="flex flex-wrap items-center justify-end gap-3">
				{#if unread > 0 || choosesJoin}
					<div class="mr-auto flex flex-col gap-2 text-sm">
						{#if unread > 0}
							<label
								class="flex items-center gap-2.5"
								{...tip(t('export.readFirst.about'))}
								data-export-read
							>
								<Switch bind:checked={wantsReading} />{amountOf('export.readFirst', unread)}
							</label>
						{/if}
						{#if choosesJoin}
							<label class="flex items-center gap-2.5">
								<Switch bind:checked={joined} />{t('export.joined')}
							</label>
						{/if}
					</div>
				{/if}
				{#if scope?.id === 'page'}
					<span class="mr-auto flex items-center gap-3">
						<Button
							variant="secondary"
							aria-describedby="{group}-print"
							aria-keyshortcuts={keyOf(PAGE_KEYS.print)}
							onclick={() => {
								window.print();
								open = false;
							}}
							data-action="print"><Printer data-icon="inline-start" />{t('tools.print')}</Button
						>
						<span id="{group}-print" class="text-muted-foreground text-xs"
							>{t('tools.print.about')}</span
						>
					</span>
				{/if}
				<div class="flex gap-3">
					<Button variant="secondary" onclick={() => (open = false)}
						>{t(without.length > 0 ? 'close' : 'cancel')}</Button
					>
					<WaitButton
						disabled={pages.length === 0 && !readsFirst}
						isWaiting={done !== null}
						waits={t('export.saving')}
						onclick={save}
						data-action="save"><Download data-icon="inline-start" />{t(saves)}</WaitButton
					>
				</div>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
