{
	// Six vertices a record: one quad around it, wide enough for its outline and a pixel's feather.
	let index = in.vi / 6u;
	let record = records[index];
	let corner = in.vi % 6u;
	let xs = array<f32, 6>(-1.0, 1.0, -1.0, -1.0, 1.0, 1.0);
	let ys = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
	let kind = record.packed & 0xffu;
	let flags = (record.packed >> 8u) & 0xffu;
	let dpr = view.resolution.x / view.size.x;
	// Device pixels to a CSS pixel, or to an image unit along the picture's x axis.
	let unit = select(dpr, length(pv.axisX) * dpr, (flags & 4u) != 0u);
	let halfWidth = record.width * 0.5 * unit;
	let pad = halfWidth + 1.0;
	let a = toDevice(record.p0);
	var axis = vec2f(1.0, 0.0);
	var extent = vec2f(0.0);
	var at = vec2f(0.0);
	if (kind == 2u) {
		// A segment, round at both ends: a quad from one end to the other.
		let along = toDevice(record.p1) - a;
		let size = length(along);
		axis = select(vec2f(1.0, 0.0), along / size, size > 1e-6);
		let normal = vec2f(-axis.y, axis.x);
		let end = select(a - axis * pad, a + along + axis * pad, xs[corner] > 0.0);
		at = end + normal * (ys[corner] * pad);
	} else {
		if (kind == 1u) {
			extent = vec2f(record.p1.x * unit);
		} else if ((flags & 8u) != 0u) {
			// A handle: its half size on screen.
			extent = record.p1 * dpr;
		} else {
			// A box on the picture's own axes.
			let u = pv.axisX * dpr;
			let lu = length(u);
			axis = select(vec2f(1.0, 0.0), u / lu, lu > 1e-12);
			extent = record.p1 * vec2f(lu, length(pv.axisY * dpr));
		}
		let normal = vec2f(-axis.y, axis.x);
		at = a + axis * (xs[corner] * (extent.x + pad)) + normal * (ys[corner] * (extent.y + pad));
	}
	let clip = vec4f(at.x / view.resolution.x * 2.0 - 1.0, 1.0 - at.y / view.resolution.y * 2.0, 0.0, 1.0);
	return Out(clip, kind, index, a, axis, extent, unpack4x8unorm(record.stroke), unpack4x8unorm(record.fill), halfWidth);
}
