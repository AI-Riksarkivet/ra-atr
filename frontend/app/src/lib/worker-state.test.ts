// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { EndpointError } from '@ra-atr/reading';
import { MODEL_PROFILES } from './model-config.ts';
import type { BBox, Rect } from './types.ts';

/** A GPU server that answers when the test says so: the same count is kept for the models in the browser. */
const { asked } = vi.hoisted(() => ({
	asked: {
		/** The server is the one that reads. */
		isServer: true,
		lines: [] as ((found: number) => void)[],
		read: [] as (() => void)[],
		/** What reading a line fails with. */
		failing: [] as ((why: Error) => void)[],
	},
}));
const box: BBox = { x: 0, y: 0, w: 100, h: 10, confidence: 1 };
vi.mock('./gpu-client.ts', () => ({
	isGpuServerEnabled: () => asked.isServer,
	gpuDetectLayout: async () => ({ regions: [{}, {}] }),
	gpuDetectLines: () =>
		new Promise((resolve) => {
			asked.lines.push((found) => resolve({ lines: Array.from({ length: found }, () => box) }));
		}),
	gpuTranscribe: () =>
		new Promise((resolve, reject) => {
			asked.read.push(() => resolve({ text: 'text', confidence: 1 }));
			asked.failing.push(reject);
		}),
}));

const { HTRWorkerState } = await import('./worker-state.svelte.ts');

/** Until the answers that were given are taken in. */
const settled = () => new Promise((resolve) => setTimeout(resolve));
const whole: Rect = { x: 0, y: 0, w: 1000, h: 1000 };

beforeEach(() => {
	vi.unstubAllGlobals();
	asked.isServer = true;
	asked.lines = [];
	asked.read = [];
	asked.failing = [];
});

function pageOfTwoRegions(): InstanceType<typeof HTRWorkerState> {
	const lines = new HTRWorkerState();
	lines.addImage('page', new Blob());
	lines.onLayoutDetected = (page, regions) => {
		for (const _ of regions) lines.transcribeRegion(page, whole.x, whole.y, whole.w, whole.h);
	};
	return lines;
}

it('says how many lines are left once all of them are found', async () => {
	const lines = pageOfTwoRegions();
	expect(lines.linesLeft).toBe(0);
	void lines.run('page');
	expect(lines.linesLeft).toBeNull();
	await settled();
	const [first, second] = asked.lines;
	first(1);
	await settled();
	// One line is found and read already, and the other region's are still looked for.
	expect(asked.read).toHaveLength(1);
	expect(lines.linesLeft).toBeNull();
	second(2);
	await settled();
	expect(lines.linesLeft).toBe(3);
	asked.read[0]();
	await settled();
	expect(lines.linesLeft).toBe(2);
	expect(lines.busy).toBe(true);
	for (const answer of asked.read) answer();
	await settled();
	expect(lines.linesLeft).toBe(0);
	expect(lines.busy).toBe(false);
});

it('counts anew after a region without lines, and after a page that was stopped', async () => {
	const lines = pageOfTwoRegions();
	void lines.run('page');
	await settled();
	asked.lines[0](0);
	await settled();
	expect(lines.linesLeft).toBeNull();
	lines.stopAll();
	expect(lines.linesLeft).toBe(0);
	void lines.run('page');
	await settled();
	for (const found of asked.lines.slice(2)) found(1);
	await settled();
	expect(lines.linesLeft).toBe(2);
});

it('reads one line that is known already, as the only one', async () => {
	const lines = new HTRWorkerState();
	lines.addImage('page', new Blob());
	const read = vi.fn();
	lines.onLineComplete = read;
	lines.transcribeLine('page', 7, { ...box, y: 40, polygon: [{ x: 0, y: 40 }] });
	expect(lines.linesLeft).toBe(1);
	await settled();
	expect(asked.lines).toHaveLength(0);
	asked.read[0]();
	await lines.whenIdle();
	expect(read).toHaveBeenCalledExactlyOnceWith(
		'page',
		7,
		expect.objectContaining({ text: 'text' }),
	);
	expect(lines.linesLeft).toBe(0);
});

it('says of a line that it could not be read, and of a server that is gone that it is gone', async () => {
	const lines = new HTRWorkerState();
	lines.addImage('page', new Blob());
	const read = vi.fn();
	lines.onLineComplete = read;
	for (const id of [7, 8]) lines.transcribeLine('page', id, box);
	await settled();
	asked.failing[0](new Error('no text in it'));
	await settled();
	expect(read).toHaveBeenCalledExactlyOnceWith(
		'page',
		7,
		expect.objectContaining({ failed: 'no text in it' }),
	);
	expect(lines.error).toBeNull();
	asked.failing[1](new EndpointError('unreachable', 'Failed to fetch'));
	await settled();
	expect(read).toHaveBeenCalledOnce();
	expect(lines.error).toMatchObject({ message: 'Failed to fetch' });
});

interface Message {
	type: string;
	payload: unknown;
}

/** The models of this browser, ready: what each of their workers was told, and what one of them answers. */
async function inTheBrowser() {
	const told: Message[] = [];
	const workers: ReadyWorker[] = [];
	class ReadyWorker extends EventTarget {
		onmessage: ((e: { data: object }) => void) | null = null;
		/** The kinds of what it was told. */
		readonly told = new Set<string>();
		constructor() {
			super();
			workers.push(this);
		}
		postMessage(message: Message): void {
			told.push(message);
			this.told.add(message.type);
			if (message.type.startsWith('load_model'))
				queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } }));
		}
	}
	vi.stubGlobal('Worker', ReadyWorker);
	asked.isServer = false;
	const lines = new HTRWorkerState();
	await lines.loadModels(MODEL_PROFILES['swedish-lion']);
	lines.addImage('page', new Blob());
	/** From the worker that was asked for it. */
	const answer = (to: string, message: Message): void =>
		workers.find((worker) => worker.told.has(to))!.onmessage!({ data: message });
	return { lines, told, answer };
}

it('gives the models in the browser the outline of a line with its box', async () => {
	const { lines, told } = await inTheBrowser();
	const polygon = [{ x: 0, y: 40 }];
	lines.transcribeLine('page', 7, { ...box, polygon });
	const { x, y, w, h } = box;
	const payload = { imageId: 'page', regionId: 'region-1', lineIndex: 7, bbox: { x, y, w, h } };
	expect(told.at(-1)).toEqual({ type: 'transcribe_line', payload: { ...payload, polygon } });
});

it('has the lines of the whole page put into its regions before any of them is read', async () => {
	const { lines, told, answer } = await inTheBrowser();
	const detected = vi.fn();
	lines.onLayoutDetected = detected;
	void lines.run('page');
	const region = { ...whole, label: 'text', confidence: 0.9 };
	answer('detect_layout', { type: 'layout_result', payload: { imageId: 'page', regions: [] } });
	expect(told.at(-1)).toEqual({ type: 'fill_regions', payload: { imageId: 'page', regions: [] } });
	expect(detected).not.toHaveBeenCalled();
	expect(lines.busy).toBe(true);
	// The region was passed over, and is made of the lines that were found.
	const filled = { type: 'regions_filled', payload: { imageId: 'page', regions: [region] } };
	answer('fill_regions', filled);
	expect(detected).toHaveBeenCalledExactlyOnceWith('page', [region]);
	expect(lines.busy).toBe(false);
});

it('takes nothing in of a page that was stopped while its lines were looked for', async () => {
	const { lines, answer } = await inTheBrowser();
	const detected = vi.fn();
	lines.onLayoutDetected = detected;
	void lines.run('page');
	answer('detect_layout', { type: 'layout_result', payload: { imageId: 'page', regions: [] } });
	lines.stopAll();
	answer('fill_regions', { type: 'regions_filled', payload: { imageId: 'page', regions: [] } });
	expect(detected).not.toHaveBeenCalled();
});

it('is no longer busy with a page whose lines cannot be looked for', async () => {
	const { lines, answer } = await inTheBrowser();
	void lines.run('page');
	answer('detect_layout', { type: 'layout_result', payload: { imageId: 'page', regions: [] } });
	answer('fill_regions', { type: 'error', payload: { message: 'out of memory' } });
	await lines.whenIdle();
	expect(lines.busy).toBe(false);
	expect(lines.error).not.toBeNull();
});
