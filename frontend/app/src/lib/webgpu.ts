/** What the browser tells of the graphics card, and gives a page of it. */
import { adapterNote } from './reader/gpu-kind.ts';

export interface Graphics {
	/** Who made it, as people know them; '' where the browser does not say. */
	maker: string;
	/** A part of the processor, many times slower than a card of its own. A guess: the browser names it, no more. */
	isBuiltIn: boolean;
}

/**
 * Why there is none that a page can compute on. `insecure`: the page did not come over https, and browsers keep the card
 * from such a one; `noWebGpu`: this browser lets no page compute on it; `noCard`: it would, and has found none.
 */
export type NoGraphics = 'insecure' | 'noWebGpu' | 'noCard';

/** The makers that browsers name, by the name that they have for them. */
const MAKERS: Readonly<Record<string, string>> = {
	nvidia: 'NVIDIA',
	amd: 'AMD',
	intel: 'Intel',
	apple: 'Apple',
	qualcomm: 'Qualcomm',
	arm: 'ARM',
};

/** An adapter of the software's own does not count: a model of gigabytes would take minutes a line on it. */
export async function graphics(): Promise<Graphics | NoGraphics> {
	const { gpu, userAgent } = navigator as Partial<Navigator>;
	if (!gpu) return isSecureContext ? 'noWebGpu' : 'insecure';
	const adapter = await adapterOf(gpu);
	// Browsers of some years ago have this on the adapter, or do not tell of it at all.
	const { info, isFallbackAdapter } = (adapter ?? {}) as Partial<GPUAdapter> & {
		isFallbackAdapter?: boolean;
	};
	if (!adapter || info?.isFallbackAdapter || isFallbackAdapter) return 'noCard';
	const { vendor = '', architecture = '', description = '' } = info ?? {};
	const { integrated } = adapterNote({ vendor, architecture, description }, userAgent ?? '');
	return { maker: MAKERS[vendor.toLowerCase()] ?? '', isBuiltIn: integrated };
}

/** Every card gives a page a piece of its memory that is as large as this, in bytes. */
const PIECE = 256 * 2 ** 20;

/**
 * Whether the card has so many bytes free for a page. The only way to know is to ask for them; they are given back at
 * once. A yes is no promise: some computers lend the card of their own memory, and it is slow then.
 */
export async function hasRoomFor(bytes: number): Promise<boolean> {
	const { gpu } = navigator as Partial<Navigator>;
	const device = await (gpu && (await adapterOf(gpu)))?.requestDevice().catch(() => null);
	// It is for the model to say what is wrong with this one.
	if (!device) return true;
	device.pushErrorScope('out-of-memory');
	for (let asked = 0; asked < bytes; asked += PIECE)
		device.createBuffer({ size: PIECE, usage: GPUBufferUsage.STORAGE });
	const isRefused = await Promise.race([
		device.popErrorScope().then((error) => error !== null),
		device.lost.then(() => true),
	]);
	device.destroy();
	return !isRefused;
}

/** The faster card, where there are two of them; null where a page gets none. */
export async function adapterOf(gpu: GPU): Promise<GPUAdapter | null> {
	const ask = () => gpu.requestAdapter({ powerPreference: 'high-performance' });
	try {
		// A browser that has only just been started may say twice that it has none before it has found one.
		return (await ask()) ?? (await ask()) ?? (await ask()) ?? (await gpu.requestAdapter());
	} catch {
		return null;
	}
}
