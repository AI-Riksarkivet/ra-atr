/**
 * How a model's proposal is drawn beside an accepted shape (`shapes.vertex.wgsl` reads it as the shape layer's uniform),
 * kept apart from the renderer so the CPU reference that holds it to its contrast (`outline-reference.ts`) reads the same
 * numbers.
 */

/** How a model's proposal's outline is drawn (`PROPOSAL`, the uniform `shapes.vertex.wgsl` reads). */
export interface ProposalLook {
	/** Its width as a share of an accepted outline's, and the least it is drawn, in device pixels. */
	width: number;
	minDevicePx: number;
	/** How far its colour is lightened toward white. */
	light: number;
	/** The halo either side of it: its width in CSS pixels, the least it is drawn in device pixels, and its colour. */
	haloPx: number;
	haloMinDevicePx: number;
	halo: readonly [number, number, number, number];
}

/** A proposal's outline beside an accepted one's: its width's share, the least it is drawn (device pixels, at alpha 1),
 *  and how far its colour is lightened; and the dark halo either side of it, its width in CSS pixels, the least it is
 *  drawn in device pixels, and its colour. Over white the halo is what reads, over black the lightened outline, each
 *  past 3:1 at every place the edge falls on the pixel grid, at a device pixel ratio of 1 or 2 (the sweep in
 *  `outline-reference.test.ts`). */
export const PROPOSAL: ProposalLook = {
	width: 0.6,
	minDevicePx: 1.2,
	light: 0.45,
	haloPx: 1,
	haloMinDevicePx: 2,
	halo: [0, 0, 0, 0.45],
};
