// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { memoryHere } from './memory.ts';

const { invoke, isTauri } = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri }));

beforeEach(() => {
	invoke.mockReset();
	isTauri.mockReset().mockReturnValue(false);
	vi.stubGlobal('navigator', {});
});
afterEach(() => vi.unstubAllGlobals());

it('a browser tells how much memory the computer has, or nobody does', async () => {
	expect(await memoryHere()).toBeNull();
	vi.stubGlobal('navigator', { deviceMemory: 8 });
	expect(await memoryHere()).toBe(8);
	expect(invoke).not.toHaveBeenCalled();
});

it('the desktop app asks the computer where its window does not tell', async () => {
	isTauri.mockReturnValue(true);
	// What Linux says of 8 GB, of which it keeps some for itself.
	invoke.mockResolvedValue(8_153_616_384);
	expect(await memoryHere()).toBe(8);
	expect(invoke).toHaveBeenCalledExactlyOnceWith('computer_memory');
	invoke.mockResolvedValue(null);
	expect(await memoryHere()).toBeNull();
	invoke.mockRejectedValue('not allowed');
	expect(await memoryHere()).toBeNull();
	// On Windows it does.
	vi.stubGlobal('navigator', { deviceMemory: 16 });
	invoke.mockClear();
	expect(await memoryHere()).toBe(16);
	expect(invoke).not.toHaveBeenCalled();
});
