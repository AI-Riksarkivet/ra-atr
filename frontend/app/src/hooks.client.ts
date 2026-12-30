import type { ClientInit, HandleClientError } from '@sveltejs/kit/hooks';
import { isTauri } from '@tauri-apps/api/core';
import { startPerf } from '@ra-atr/page-viewer/light';
import { nameOf, watchFaults } from '#lib/log/faults.ts';
import { log } from '#lib/log/log.svelte.ts';
import { faultOf, note, onNote } from '#lib/log/note.ts';
import { tellFault } from '#lib/log/tell-fault.ts';
import { keepSignature } from '#lib/private-space.ts';
import { clearOut } from '#lib/shell/clear-out.svelte.ts';
import { newer } from '#lib/shell/newer.svelte.ts';
import { telemetry } from '#lib/telemetry/telemetry.svelte.ts';
import { tellOfSharing } from '#lib/telemetry/tell.ts';
import { versionText } from '#lib/version.ts';

// A static Space opens the app by the name of its file, which is no address of the app.
if (location.pathname === '/index.html') history.replaceState(null, '', `/${location.search}`);
// Before all else: where everything is to be removed, nothing starts that would keep something.
const starts = !clearOut.begin();
// Then this, so that nothing goes wrong unheard.
if (starts) log.start();
// Before anything is fetched.
const signatureKept = keepSignature();
if (isTauri()) void import('#lib/desktop-window.ts').then(({ actAsWindow }) => actAsWindow());
if (starts) {
	onNote((noted) => void tellFault(noted));
	void telemetry.start().then(tellOfSharing);
	watchFaults();
	if (isTauri()) newer.start();
	note('info', 'app.open', 'The app was opened', {
		facts: { version: versionText, in: isTauri() ? 'desktop app' : 'browser' },
	});
}

/** What the first page waits for. */
export const init: ClientInit = () => signatureKept;

/** A page could not be shown. What stands in its place says so (routes/+error.svelte). */
export const handleError: HandleClientError = ({ kind, error }) => {
	// An address that leads nowhere is no fault.
	if (kind !== 'unknown') return;
	note('error', 'app.page', 'A page of the app could not be shown', { error });
	const fault = faultOf(error);
	return {
		detail: `${fault.type}: ${fault.message}`,
		isMissing: nameOf(fault) === 'app.part',
	};
};

// `?perf=1` measures the page view.
startPerf(new URL(location.href));
// The graphics card is asked for once, before the first page is opened. The start itself does not wait for it, nor for
// the code that draws with it.
void import('@ra-atr/page-viewer/gpu').then(({ acquireGpu }) => acquireGpu());
