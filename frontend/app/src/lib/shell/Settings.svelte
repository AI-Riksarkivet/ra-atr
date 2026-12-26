<script lang="ts">
	// The person's own settings: how the app looks and which language it speaks.
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import { Button } from '@ui-kit/core/button';
	import { Settings2 } from '@lucide/svelte';
	import { getLocale, setLocale, t, type Locale } from '#lib/i18n.svelte.ts';
	import { telemetry } from '#lib/telemetry/telemetry.svelte.ts';
	import { look } from '#lib/workspace/look.svelte.ts';
	import AccentDialog from './AccentDialog.svelte';
	import AppearanceItems from './AppearanceItems.svelte';

	// Its dialog outlives the menu that opens it.
	let accentOpen = $state(false);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" aria-label={t('settings')}>
				<Settings2 />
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
		<DropdownMenu.Separator />
		<DropdownMenu.Label>{t('settings.speed')}</DropdownMenu.Label>
		<DropdownMenu.RadioGroup
			bind:value={
				() => (look.measured ? 'shown' : 'hidden'), (value) => (look.measured = value === 'shown')
			}
			data-frame-rate
		>
			<DropdownMenu.RadioItem value="hidden">{t('settings.speed.hidden')}</DropdownMenu.RadioItem>
			<DropdownMenu.RadioItem value="shown">{t('settings.speed.shown')}</DropdownMenu.RadioItem>
		</DropdownMenu.RadioGroup>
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
	</DropdownMenu.Content>
</DropdownMenu.Root>

<AccentDialog bind:open={accentOpen} />
