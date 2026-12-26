(t: vec2u, origin: vec2u, fraction: f32) -> f32 {
	// A time less the origin, both whole numbers of units as (low, high) words, less the origin's fraction of a unit:
	// subtracted word by word with the borrow, and only the difference made a float, so a time hours along is as exact as
	// one at the start.
	let low = t.x - origin.x;
	let high = t.y - origin.y - select(0u, 1u, t.x < origin.x);
	if (high == 0u) {
		return f32(low) - fraction;
	}
	if (high == 0xffffffffu && low != 0u) {
		return -f32(0u - low) - fraction;
	}
	return f32(bitcast<i32>(high)) * 4294967296.0 + f32(low) - fraction;
}
