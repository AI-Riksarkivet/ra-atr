import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnPrompt } from '@ra-atr/reading';
import type { ImageDocument } from '#lib/types.ts';

const stands = vi.hoisted(() => ({ all: {} as Record<string, unknown> }));
/** A stand-in whose fields are state, as those of the real one. */
function watched<T extends object>(name: string, fields: T): T {
	const state = $state(fields);
	stands.all[name] = state;
	return state;
}
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine: watched('engine', {}) }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: Object.assign(watched('reading', { asked: false }), {
		isAsked: () => (stands.all.reading as { asked: boolean }).asked,
	}),
}));

const { engineDialog } = await import('./engine-dialog.svelte.ts');
const { engine, reading } = stands.all as {
	engine: {
		phase: string;
		model: object | null;
		fit: { on: string | null } | null;
		recordName: string;
		asked: { own?: OwnPrompt } | null;
	};
	reading: { asked: boolean };
};

beforeEach(() => {
	Object.assign(engine, { phase: 'ready', model: null, fit: null, recordName: 'Qwen', asked: {} });
	reading.asked = false;
	engineDialog.show();
});

/** A page as the model has read it, asked that. */
const readBy = (model: string, prompt?: OwnPrompt) =>
	({
		groups: [{ id: 'g', name: '', lineIds: [1], collapsed: false, model }],
		lines: [{ id: 1, text: 'a', confidence: 1, complete: true, bbox: {} }],
		reads: [{ id: 'read-1', status: 'done', groupIds: ['g'], ...(prompt && { prompt }) }],
	}) as unknown as ImageDocument;

describe('what is chosen', () => {
	it('reads no page where the dialog was not opened for one', () => {
		expect(engineDialog.canRead).toBe(false);
	});

	it('reads the page that it was opened for, unless it has read that already', () => {
		engineDialog.show(readBy('Tridis'));
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([true, false]);
		engine.recordName = 'Tridis';
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([false, true]);
		// A person has it asked something else meanwhile.
		engine.asked = { own: { words: 'Läs.' } };
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([true, false]);
		engineDialog.show(readBy('Tridis', { words: 'Läs.' }));
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([false, true]);
	});

	it('reads it again also with the prompt that it was read with, where only that is changed', () => {
		// The page may have been read before the app noted what was asked.
		engineDialog.showPrompt(readBy('Qwen'));
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([true, true]);
		engine.asked = { own: { asRegions: true } };
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([true, false]);
		// Opened anew for a page, it is a choice of models again.
		engine.asked = {};
		engineDialog.show(readBy('Qwen'));
		expect([engineDialog.canRead, engineDialog.isRepeat]).toEqual([false, true]);
	});

	it('does not read what waits for its turn, nor where it cannot', () => {
		engineDialog.show(readBy('Tridis'));
		reading.asked = true;
		expect(engineDialog.canRead).toBe(false);
		reading.asked = false;
		// No server is connected.
		engine.phase = 'off';
		expect(engineDialog.canRead).toBe(false);
		Object.assign(engine, { model: {}, fit: { on: 'webgpu' } });
		expect(engineDialog.canRead).toBe(true);
		engine.fit = { on: null };
		expect(engineDialog.canRead).toBe(false);
	});
});
