/** The part of WebGPU's API this page asks about, without the full type package. */
interface GpuLike {
	requestAdapter(options?: { powerPreference?: 'high-performance' | 'low-power' }): Promise<{
		info?: { isFallbackAdapter?: boolean };
		isFallbackAdapter?: boolean;
	} | null>;
}

/**
 * Whether this browser has a graphics card it lets a page compute on. A software adapter does not count:
 * a model of gigabytes would take minutes a line on it.
 */
export async function hasWebGpu(): Promise<boolean> {
	const gpu = (navigator as Navigator & { gpu?: GpuLike }).gpu;
	if (!gpu) return false;
	try {
		const adapter =
			(await gpu.requestAdapter({ powerPreference: 'high-performance' })) ??
			(await gpu.requestAdapter());
		if (!adapter) return false;
		return !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false);
	} catch {
		return false;
	}
}
