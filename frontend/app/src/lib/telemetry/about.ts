/** Where the app runs, said once with all that is told: which version, and on what kind of browser and graphics card. */
import type { DetectedResourceAttributes } from '@opentelemetry/resources';
import { isTauri } from '@tauri-apps/api/core';
import { COMMIT, VERSION } from '#lib/version.ts';
import { adapterOf } from '#lib/webgpu.ts';

/** Only what browsers tell any page. `given`: what whoever runs the app has to say beside it (`givenIn`). */
export function aboutHere(given: string): DetectedResourceAttributes {
	const card = cardHere();
	return {
		'service.name': 'ra-atr',
		'service.version': VERSION,
		...(COMMIT && { 'vcs.ref.head.revision': COMMIT }),
		'user_agent.original': navigator.userAgent,
		'ra_atr.runs_in': isTauri() ? 'desktop app' : 'browser',
		// Where a page may compute on none, that is worth to know, too.
		'ra_atr.gpu.vendor': card.then((info) => info?.vendor || 'none'),
		'ra_atr.gpu.architecture': card.then((info) => info?.architecture || undefined),
		...givenIn(given),
	};
}

async function cardHere(): Promise<GPUAdapterInfo | undefined> {
	const { gpu } = navigator as Partial<Navigator>;
	return gpu && (await adapterOf(gpu))?.info;
}

/** What stands in OpenTelemetry's OTEL_RESOURCE_ATTRIBUTES: `name=value,name=value`, its signs written as in an address. */
export function givenIn(text: string): Record<string, string> {
	const pairs = text.split(',').map((pair) => pair.split('='));
	const known = pairs.flatMap(([name, ...value]) => {
		try {
			return name.trim() && value.length > 0
				? [[name.trim(), decodeURIComponent(value.join('=').trim())]]
				: [];
		} catch {
			return [];
		}
	});
	return Object.fromEntries(known);
}
