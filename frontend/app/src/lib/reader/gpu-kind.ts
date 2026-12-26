/**
 * The WebGPU adapter in a few words, and whether it looks like an integrated GPU, for the line by the status.
 *
 * Chrome on Windows ignores `powerPreference` (crbug.com/369219127; Chrome's WebGPU troubleshooting page: it "always
 * uses the same GPU adapter that's been allocated for other Chrome workloads, which for laptops is generally the
 * integrated graphics card"), so on a laptop with two GPUs the page may get the integrated one. `adapter.info` has no
 * "integrated" field: this is a guess from vendor, architecture and description, shown as a hint only.
 */

export interface AdapterNote {
	/** Vendor, architecture and description as the browser gives them, e.g. "intel · xe-lpg". */
	name: string;
	/** Looks like an integrated GPU (Intel other than Arc, AMD's "Radeon Graphics" APUs, Qualcomm, ARM). */
	integrated: boolean;
	/** Windows, where Chrome picks the GPU by the browser's own setting, not by the page's request. */
	windows: boolean;
	/** A software adapter (SwiftShader). */
	software: boolean;
}

interface Info {
	vendor: string;
	architecture: string;
	description: string;
	isFallbackAdapter?: boolean;
}

export function adapterNote(info: Info, userAgent: string): AdapterNote {
	const vendor = info.vendor.toLowerCase();
	const architecture = info.architecture.toLowerCase();
	const description = info.description.toLowerCase();
	const name =
		[info.vendor, info.architecture, info.description].filter(Boolean).join(' · ') || 'unknown GPU';
	// Intel's discrete Arc cards: the "hpg" architectures (Alchemist, Battlemage) or "Arc" without a trailing
	// "Graphics" (the Core Ultra iGPU is called "Intel(R) Arc(TM) Graphics").
	const intelDiscrete =
		/hpg|alchemist|battlemage/.test(architecture) ||
		/arc\(tm\)\s+[ab]\d{3}|arc\s+[ab]\d{3}/.test(description);
	const amdIntegrated =
		/radeon\(tm\)\s+(\d+m\s+)?graphics|radeon\s+(\d+m\s+)?graphics|vega\s+\d+\s+graphics|radeon\s+8\d0m/.test(
			description,
		);
	const integrated =
		!info.isFallbackAdapter &&
		((vendor.includes('intel') && !intelDiscrete) ||
			(vendor.includes('amd') && amdIntegrated) ||
			/qualcomm|arm|imagination/.test(vendor));
	return {
		name,
		integrated,
		windows: /windows/i.test(userAgent),
		software: info.isFallbackAdapter === true,
	};
}
