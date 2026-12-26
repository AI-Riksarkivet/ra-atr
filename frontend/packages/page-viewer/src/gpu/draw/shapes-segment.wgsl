(p: vec2f, r: u32) -> vec2f {
	// How far a device pixel is from the segment of record r, and how long the segment is, both in device pixels.
	let record = records[r];
	let a = toDevice(record.p0);
	let ab = toDevice(record.p1) - a;
	let h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-12), 0.0, 1.0);
	return vec2f(length(p - a - ab * h), length(ab));
}
