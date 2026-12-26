/**
 * The view every surface's shaders read (`docs/design/renderer.md` §2.2, §6.1 item 9): the canvas's size in CSS pixels
 * and in device pixels, and the deterministic-coverage switch. One uniform per surface, written when its size changes;
 * a pipeline reads it as the `view` entry of its bind group layout, which each renderer fills with its surface's.
 */
import { d } from 'typegpu';

export const View = d.struct({
	/** The canvas in CSS pixels. */
	size: d.vec2f,
	/** The canvas in device pixels: its drawing buffer. */
	resolution: d.vec2f,
	/** 1: every analytic coverage is drawn as `step(0.5)` (`host.ts` `deterministicCoverage`); 0: feathered. */
	deterministic: d.u32,
});
