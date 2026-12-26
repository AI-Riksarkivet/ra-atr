/**
 * What can go wrong with a model in this browser, as the names of the errors that say it. A name goes with its error
 * from a worker to the page, which has words for it (`engine/failure.ts`).
 */

/** The graphics card has no memory left. */
export const MEMORY_FULL = 'GpuMemoryFull';
/** The graphics card does not compute the model as it should. */
export const DEVICE_UNFIT = 'DeviceUnfit';
/** The model broke off in its work, and does no more until it is loaded anew. */
export const MODEL_BROKEN = 'ModelBroken';
/** The network cut a download off. */
export const CUT_OFF = 'DownloadCutOff';

/** An error on its way from a worker to the page. */
export interface Told {
	name: string;
	message: string;
}

export const tell = (error: unknown): Told =>
	error instanceof Error
		? { name: error.name, message: error.message }
		: { name: 'Error', message: String(error) };

/** The error under another name. A new one: the names of the browser's own errors cannot be changed. */
export const named = (name: string, error: unknown): Error =>
	Object.assign(new Error(tell(error).message, { cause: error }), { name });

export const untold = ({ name, message }: Told): Error => named(name, message);

/**
 * What the messages of onnxruntime say of the graphics card. Their numbers are WebGPU's own: 3 is
 * `WGPUErrorType_OutOfMemory`, and 1 `WGPUDeviceLostReason_Unknown`; a device that was only let go of is lost with a 2.
 */
const SAYS = [
	[MEMORY_FULL, /WebGPU device error\(3\)/],
	[MODEL_BROKEN, /WebGPU device lost(\.| \(1\))/],
] as const;

let trouble: Error | null = null;

function hear(message: string): void {
	const name = trouble ? undefined : SAYS.find(([, words]) => words.test(message))?.[0];
	if (name) trouble = named(name, message.slice(0, 500));
}

/**
 * Listen to the runtime's log, which it writes to the console. A call that fails for want of memory, and every call
 * after it, complains of an invalid buffer: only the log says why. To be called in a worker before the runtime starts.
 */
export function watchGpu(): void {
	const write = console.error.bind(console);
	console.error = (...args: unknown[]) => {
		hear(args.map(String).join(' '));
		write(...args);
	};
}

/** Why a call of the runtime's failed: what happened to the graphics card, or else what it failed with. */
export function reasonOf(error: unknown): Error {
	hear(tell(error).message);
	return trouble ?? (error instanceof Error ? error : untold(tell(error)));
}

/**
 * Throw where the graphics card has come to grief since the worker started: nothing that is computed on it from then on
 * is to be trusted.
 */
export function checkGpu(): void {
	if (trouble) throw trouble;
}
