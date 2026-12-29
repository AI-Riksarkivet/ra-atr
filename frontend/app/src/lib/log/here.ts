/** Where the app runs and what it reads with: what whoever is asked for help wants to know first. In English, as the log. */
import { isTauri } from '@tauri-apps/api/core';
import { engine, type EnginePhase } from '#lib/engine/engine.svelte.ts';
import type { EngineId } from '#lib/engine/engines.ts';
import type { Place } from '#lib/engine/fit.ts';
import { getLocale } from '#lib/i18n.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { memoryHere } from '#lib/memory.ts';
import { versionText } from '#lib/version.ts';
import { adapterOf } from '#lib/webgpu.ts';

/** Each with what it is about. */
export type Here = readonly (readonly [string, string])[];

const isFramed = (): boolean => globalThis.parent !== globalThis.self;

export async function aboutHere(): Promise<Here> {
	const { innerWidth, innerHeight, devicePixelRatio } = window;
	const placed = isTauri()
		? 'the desktop app'
		: isFramed()
			? 'inside another page'
			: 'in a browser';
	const { keeps } = library;
	return [
		['ra-atr', `${versionText}, ${placed}`],
		['Browser', navigator.userAgent],
		['Graphics', await graphicsHere()],
		['Computer', await computerHere()],
		['Reads with', reader()],
		['Window', `${innerWidth} × ${innerHeight} at ${devicePixelRatio}×, ${getLocale()}`],
		['Pages', keeps ? 'kept in this browser' : 'not kept: this browser stores nothing'],
	];
}

/** Models need these of a card, or are faster with them. */
const FEATURES = ['shader-f16', 'subgroups'];

async function graphicsHere(): Promise<string> {
	const { gpu } = navigator as Partial<Navigator>;
	if (!gpu) return `no WebGPU${isSecureContext ? '' : ': the page did not come over https'}`;
	const adapter = await adapterOf(gpu);
	if (!adapter) return 'WebGPU, but no graphics card for it';
	const { vendor, architecture, description } = adapter.info ?? {};
	const name = [vendor, architecture, description].filter(Boolean).join(' ') || 'no name';
	const has = FEATURES.filter((feature) => adapter.features.has(feature));
	const buffer = Math.round(adapter.limits.maxBufferSize / 2 ** 20);
	return `${name}, ${has.length > 0 ? `with ${has.join(' and ')}` : 'without shader-f16'}, buffers up to ${buffer} MB`;
}

async function computerHere(): Promise<string> {
	const { hardwareConcurrency } = navigator;
	const gigabytes = await memoryHere();
	const memory = gigabytes ? `at least ${gigabytes} GB of memory` : 'memory not told';
	const isShared = typeof SharedArrayBuffer !== 'undefined';
	return `${memory}, ${hardwareConcurrency} threads${isShared ? '' : ', of which a page gets one'}`;
}

const SERVERS: Partial<Record<EngineId, string>> = {
	server: 'the project’s own GPU server',
	endpoint: 'a server with a page reader (OpenAI’s API)',
	'model-server': 'a server with the model protocol',
	claude: 'Claude, at Anthropic',
};

const PLACES: Readonly<Record<Place, string>> = {
	card: 'the graphics card',
	builtIn: 'the graphics of the processor',
	processor: 'the processor',
};

const PHASES: Readonly<Record<EnginePhase, string>> = {
	off: 'not started',
	asking: 'asked about first',
	loading: 'starting',
	away: 'away, and tried again by itself',
	ready: 'ready',
	failed: 'failed',
};

function reader(): string {
	const { id, model, fit, phase, failure } = engine;
	const where = fit?.on ? PLACES[fit.on] : 'this computer';
	const name = model ? `${model.name.en} on ${where}` : (SERVERS[id] ?? id);
	return `${name}: ${PHASES[phase]}${failure?.trouble ? ` (${failure.trouble})` : ''}`;
}
