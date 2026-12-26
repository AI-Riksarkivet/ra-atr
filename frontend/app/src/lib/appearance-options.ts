import type { AppearanceOptions } from '@ui-kit/core/appearance';

/**
 * Where a person's theme, mode and accent are kept, and what a first visit gets. Named once, for the design system's
 * Vite plugin (it builds the script that sets the theme before the first paint, `vite.config.ts`) and for the store the
 * root layout starts, so that both read one record.
 */
export const APPEARANCE: AppearanceOptions = {
	storageKey: 'ra-atr-appearance',
	defaults: { theme: 'ink', mode: 'system' },
};
