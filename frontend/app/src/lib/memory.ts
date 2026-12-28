/** How much memory the computer has. */
import { invoke, isTauri } from '@tauri-apps/api/core';

/**
 * In GB; null where nobody says. Chrome and Edge tell a page in coarse steps (2, 4, 8, 16, 32), and so does the desktop
 * app's window on Windows. On Linux and on a Mac the app asks the computer (`src-tauri/src/memory.rs`).
 */
export async function memoryHere(): Promise<number | null> {
	const { deviceMemory } = navigator as { deviceMemory?: number };
	if (deviceMemory || !isTauri()) return deviceMemory ?? null;
	const bytes = await invoke<number | null>('computer_memory').catch(() => null);
	return bytes === null ? null : Math.round(bytes / 2 ** 30);
}
