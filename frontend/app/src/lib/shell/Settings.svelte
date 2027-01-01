<script lang="ts">
	// The person's own settings: how the app looks and which language it speaks. Last, under which licences its parts are.
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { Button } from '@ui-kit/core/button';
	import { ExternalLink, HardDrive, Replace, Scale, Settings } from '@lucide/svelte';
	import { isTauri } from '@tauri-apps/api/core';
	import { asset } from '$app/paths';
	import { saveFile } from '#lib/computer.ts';
	import { getLocale, setLocale, t, type Locale } from '#lib/i18n.svelte.ts';
	import { ownWords } from '#lib/library/own-words.svelte.ts';
	import { signed } from '#lib/private-space.ts';
	import { telemetry } from '#lib/telemetry/telemetry.svelte.ts';
	import { look } from '#lib/workspace/look.svelte.ts';
	import Submenu from '#lib/ui/submenu.svelte';
	import AccentDialog from './AccentDialog.svelte';
	import AppearanceItems from './AppearanceItems.svelte';
	import KeptHere from './KeptHere.svelte';
	import OwnWords from './OwnWords.svelte';
	import { newer } from './newer.svelte.ts';

	const id = $props.id();

	// Their dialogs outlive the menu that opens them.
	let accentOpen = $state(false);
	let keptOpen = $state(false);

	/** The build writes the file beside this one (scripts/licences.ts). */
	const LICENCES = asset('licences/OpenMDW-1.1.txt').replace('OpenMDW-1.1', 'bundled');

	/** The desktop app's window has no way back from a text, so there a person gets the file. */
	async function saveLicences(): Promise<void> {
		const bytes = async () => (await fetch(LICENCES)).blob();
		await saveFile({ name: 'ra-atr-licences.txt', type: 'text/plain', bytes });
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={t('settings')}>
				<Settings />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="max-w-80 min-w-64" side="bottom" align="end" sideOffset={6}>
		<DropdownMenu.Label>{t('settings.language')}</DropdownMenu.Label>
		<DropdownMenu.RadioGroup
			bind:value={getLocale, (locale: string) => setLocale(locale as Locale)}
		>
			<DropdownMenu.RadioItem value="sv" lang="sv">Svenska</DropdownMenu.RadioItem>
			<DropdownMenu.RadioItem value="en" lang="en">English</DropdownMenu.RadioItem>
		</DropdownMenu.RadioGroup>
		<DropdownMenu.Separator />
		<AppearanceItems onaccent={() => (accentOpen = true)} />
		<Submenu
			label={t('settings.speed')}
			value={t(look.measured ? 'settings.speed.shown' : 'settings.speed.hidden')}
		>
			<DropdownMenu.RadioGroup
				bind:value={
					() => (look.measured ? 'shown' : 'hidden'), (value) => (look.measured = value === 'shown')
				}
				data-frame-rate
			>
				<DropdownMenu.RadioItem value="hidden">{t('settings.speed.hidden')}</DropdownMenu.RadioItem>
				<DropdownMenu.RadioItem value="shown">{t('settings.speed.shown')}</DropdownMenu.RadioItem>
			</DropdownMenu.RadioGroup>
		</Submenu>
		{#if isTauri()}
			<DropdownMenu.Separator />
			<DropdownMenu.Label>{t('newer.settings')}</DropdownMenu.Label>
			<DropdownMenu.RadioGroup
				bind:value={() => (newer.isOn ? 'told' : 'not'), (value) => (newer.isOn = value === 'told')}
				aria-describedby={id}
				data-newer
			>
				<DropdownMenu.RadioItem value="told">{t('newer.on')}</DropdownMenu.RadioItem>
				<DropdownMenu.RadioItem value="not">{t('newer.off')}</DropdownMenu.RadioItem>
			</DropdownMenu.RadioGroup>
			<p {id} class="text-muted-foreground px-2 pb-1.5 text-xs text-pretty">{t('newer.how')}</p>
		{/if}
		{#if telemetry.to}
			<DropdownMenu.Separator />
			<DropdownMenu.Label>{t('sharing.title')}</DropdownMenu.Label>
			<DropdownMenu.RadioGroup
				bind:value={
					() => (telemetry.isOn ? 'shared' : 'not'),
					(value) => (telemetry.isOn = value === 'shared')
				}
				data-sharing
			>
				<DropdownMenu.RadioItem value="shared">
					<span class="wrap-anywhere">{t('sharing.on', { to: telemetry.to })}</span>
				</DropdownMenu.RadioItem>
				<DropdownMenu.RadioItem value="not">{t('sharing.off')}</DropdownMenu.RadioItem>
			</DropdownMenu.RadioGroup>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Item onSelect={() => (ownWords.isOpen = true)} data-action="own-words">
			<Replace class="text-muted-foreground" />{t('own.open')}
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => (keptOpen = true)} data-action="kept-here">
			<HardDrive class="text-muted-foreground" />{t('here.open')}
		</DropdownMenu.Item>
		{#if isTauri()}
			<DropdownMenu.Item onSelect={() => void saveLicences()} data-action="licences">
				<Scale class="text-muted-foreground" />{t('settings.licences.save')}
			</DropdownMenu.Item>
		{:else}
			<DropdownMenu.Item data-action="licences">
				{#snippet child({ props })}
					<a {...props} href={signed(LICENCES)} target="_blank" rel="external noreferrer">
						<Scale class="text-muted-foreground" />{t('settings.licences')}<ExternalLink
							class="text-muted-foreground ml-auto"
							aria-hidden="true"
						/><span class="sr-only">{t('opensNewTab')}</span>
					</a>
				{/snippet}
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>

<AccentDialog bind:open={accentOpen} />
<KeptHere bind:open={keptOpen} />
<OwnWords bind:open={ownWords.isOpen} />
