<script lang="ts">
	// Light or dark, a theme, or an accent of the person's own, as items of a menu. The design system's own menu does the
	// same in English only. Choosing keeps the menu open, so that the page shows each choice as it is made.
	import * as DropdownMenu from '@ui-kit/core/dropdown-menu';
	import {
		appearance,
		THEMES,
		ThemeSwatch,
		type Mode,
		type ThemeId,
	} from '@ui-kit/core/appearance';
	import { Monitor, Moon, Palette, Sun } from '@lucide/svelte';
	import { t } from '#lib/i18n.svelte.ts';
	import Submenu from '#lib/ui/submenu.svelte';
	import { tip } from '#lib/ui/tips/index.ts';

	/** `onaccent`: open the choice of the accent, which outlives the menu. */
	let { onaccent }: { onaccent: () => void } = $props();

	const MODES = { light: Sun, dark: Moon, system: Monitor } as const satisfies Record<
		Mode,
		unknown
	>;
</script>

<DropdownMenu.Label>{t('settings.mode')}</DropdownMenu.Label>
<DropdownMenu.RadioGroup
	aria-label={t('settings.mode')}
	bind:value={() => appearance.mode, (mode: string) => appearance.set({ mode: mode as Mode })}
>
	{#each Object.entries(MODES) as [mode, Icon] (mode)}
		<DropdownMenu.RadioItem value={mode} closeOnSelect={false}>
			<Icon aria-hidden="true" />
			{t(`mode.${mode as Mode}`)}
		</DropdownMenu.RadioItem>
	{/each}
</DropdownMenu.RadioGroup>
<DropdownMenu.Separator />
<Submenu
	label={t('settings.theme')}
	value={appearance.accent ? t('accent') : t(`theme.${appearance.theme}`)}
>
	<DropdownMenu.RadioGroup
		aria-label={t('settings.theme')}
		data-tip-side="left"
		bind:value={
			() => appearance.theme,
			(theme: string) => appearance.set({ theme: theme as ThemeId, accent: null })
		}
	>
		{#each THEMES as { id } (id)}
			<DropdownMenu.RadioItem value={id} closeOnSelect={false} {...tip(t(`theme.${id}.about`))}>
				<span class="flex-1">{t(`theme.${id}`)}</span>
				<ThemeSwatch theme={id} />
			</DropdownMenu.RadioItem>
		{/each}
	</DropdownMenu.RadioGroup>
	<DropdownMenu.Item class="pl-7" onclick={onaccent} data-action="accent">
		<Palette aria-hidden="true" />
		<span class="flex-1">{t('accent')}…</span>
		{#if appearance.accent}
			<span class="text-muted-foreground font-mono text-xs">{appearance.accent}</span>
		{/if}
	</DropdownMenu.Item>
</Submenu>
