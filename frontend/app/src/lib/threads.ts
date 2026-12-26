/**
 * With how many threads a worker computes on the processor: this part of the cores, and at most so many. More than one
 * need a memory that they share, which a browser gives only to a site that is isolated from others by its headers.
 */
export function threadsFor(ofCores: number, most: number): number {
	// Not `crossOriginIsolated`: the desktop app's window on Linux says no to that, and shares memory all the same.
	if (typeof SharedArrayBuffer === 'undefined') return 1;
	const cores = navigator.hardwareConcurrency || 4;
	return Math.min(most, Math.max(1, Math.floor(cores * ofCores)));
}
