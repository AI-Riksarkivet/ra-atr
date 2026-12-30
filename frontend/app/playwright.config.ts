import { defineConfig } from '@playwright/test';

/** An app that runs already, such as a Space, is tried with `APP=<its address>`; else the sources are built and served. */
const app = process.env.APP;
/** Not plain `localhost`, where the app looks for a GPU server of its own. Browsers take this one for this computer, too. */
const HERE = 'http://ra-atr.localhost:4173';

/** WebGPU in software: a run is the same on every computer, and asks nothing of a graphics card. */
const CARD_IN_SOFTWARE = [
	'--enable-unsafe-webgpu',
	'--enable-features=Vulkan',
	'--use-vulkan=swiftshader',
	'--use-angle=swiftshader',
	'--use-webgpu-adapter=swiftshader',
	'--disable-vulkan-surface',
];

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// GitHub's machines stand still for some seconds at times, when a browser waits for the disk to open the app's storage.
	expect: { timeout: process.env.CI ? 20_000 : 5_000 },
	// A run that hangs ends by itself, and still says how far it came.
	globalTimeout: 15 * 60 * 1000,
	reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: app ?? HERE,
		viewport: { width: 1440, height: 900 },
		locale: 'en-US',
		trace: 'on-first-retry',
		// So that a step that cannot be done says which one it is, before the whole test runs out of time.
		actionTimeout: 10_000,
	},
	projects: [
		{
			name: 'webgpu',
			use: {
				browserName: 'chromium',
				channel: 'chromium',
				launchOptions: { args: CARD_IN_SOFTWARE },
			},
		},
		{
			// As on a computer without a graphics card, also where there is one.
			name: 'chromium',
			use: {
				browserName: 'chromium',
				channel: 'chromium',
				launchOptions: { args: ['--disable-gpu'] },
			},
		},
		{ name: 'firefox', use: { browserName: 'firefox' } },
		{ name: 'webkit', use: { browserName: 'webkit' } },
	],
	webServer: app
		? undefined
		: {
				command:
					'bun run build:desktop && bun run preview --host 127.0.0.1 --port 4173 --strictPort',
				url: 'http://127.0.0.1:4173',
				timeout: 180_000,
			},
});
