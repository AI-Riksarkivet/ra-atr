(inside: f32) -> f32 {
	// How much of a device pixel a shape holds, from how far the pixel's centre is inside its edge: feathered over one
	// pixel, or all or nothing under the deterministic switch, so a picture does not hang on an adapter's rounding.
	if (view.deterministic == 1u) {
		return select(0.0, 1.0, inside >= 0.0);
	}
	return clamp(inside + 0.5, 0.0, 1.0);
}
