/**
 * How well the models go with this computer, told before one of them is downloaded: as far as a browser lets a page know.
 * It says neither how fast the graphics card is nor how much memory that has.
 */
import { graphics, type Graphics, type NoGraphics } from '#lib/webgpu.ts';
import type { BrowserEngine } from './engines.ts';

export interface Computer {
	graphics: Graphics | NoGraphics;
	/** Its memory in GB, in the browser's coarse steps (2, 4, 8, 16, 32); null where the browser does not say. */
	memory: number | null;
	/** An iPhone or an iPad, where a page that takes more than a part of the memory is ended. */
	isPhone: boolean;
}

export async function thisComputer(): Promise<Computer> {
	const { userAgent, maxTouchPoints } = navigator;
	const { deviceMemory = null } = navigator as { deviceMemory?: number };
	// An iPad says that it is a Mac, which has no screen to touch.
	const isPhone = /iPhone|iPad/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1);
	return { graphics: await graphics(), memory: deviceMemory, isPhone };
}

/** `memory`: the computer has little; `phone`: it gives a page little. The others: no graphics card, and why. */
type Reason = 'memory' | 'phone' | NoGraphics;

/** What a model runs on; `builtIn`: graphics that are a part of the processor. */
export type Place = 'card' | 'builtIn' | 'processor';

export interface Fit {
	/** Null: it does not run here. */
	on: Place | null;
	/** Why it does not, or may not. */
	why?: Reason;
}

/** While it reads, a model takes 4 to 6 GB. A computer with 8 has them only while nothing else is open. */
const LITTLE = 8;

export function fitOf(
	{ card, processor }: Pick<BrowserEngine, 'card' | 'processor'>,
	{ graphics, memory, isPhone }: Computer,
): Fit {
	const isWithout = typeof graphics === 'string';
	if (isWithout && !processor) return { on: null, why: graphics };
	const on = isWithout || !card ? 'processor' : graphics.isBuiltIn ? 'builtIn' : 'card';
	if (isPhone) return { on, why: 'phone' };
	return memory !== null && memory <= LITTLE ? { on, why: 'memory' } : { on };
}

/** What matters most of it: why the model does not run, or may not, or else on what it does. */
export type Verdict = Place | Reason;

/** The same of the computer, which has a processor in any case. */
export type Trait = Exclude<Verdict, 'processor'>;

export function verdictOn(...of: Parameters<typeof fitOf>): Verdict {
	const { on, why } = fitOf(...of);
	// Where it runs on nothing, there is always a reason.
	return why ?? on!;
}

/** What there is to tell of the computer, whatever the model: its graphics, and what else may keep one from running. */
export function aboutComputer({ graphics, memory, isPhone }: Computer): Trait[] {
	const card = typeof graphics === 'string' ? graphics : graphics.isBuiltIn ? 'builtIn' : 'card';
	if (isPhone) return [card, 'phone'];
	return memory !== null && memory <= LITTLE ? [card, 'memory'] : [card];
}
