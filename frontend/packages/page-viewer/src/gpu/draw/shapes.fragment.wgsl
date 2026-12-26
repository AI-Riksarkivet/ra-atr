{
	// Every distance here is a count of device pixels, from the pixel's centre. A fragment outside the shape is drawn with
	// nothing of it: no fragment is thrown away, which costs more under overdraw than blending nothing.
	let p = in.position.xy;
	let halfWidth = in.line.x;
	// A proposal's dark halo past its stroke, each side, as a count of device pixels; none for any other row.
	let halo = in.line.z;
	var stroke = 0.0;
	var ring = 0.0;
	var fill = 0.0;
	if (in.kind == 2u) {
		// A segment of a path, as far as it is the segment nearest the pixel; two segments covering one pixel are as far
		// apart as two half strokes and a feather.
		let distance = ownDistance(p, in.index, 2.0 * (halfWidth + halo) + 2.0);
		stroke = coverage(halfWidth - distance);
		ring = coverage(halfWidth + halo - distance);
	} else if (in.kind == 3u) {
		// A link: its line up to the base of its arrowhead, and the arrowhead, each pixel once.
		let ab = in.b - in.a;
		let tip = min(in.extent.x, length(ab));
		let base = in.b - in.axis * tip;
		let ae = base - in.a;
		let h = clamp(dot(p - in.a, ae) / max(dot(ae, ae), 1e-12), 0.0, 1.0);
		let line = coverage(halfWidth - length(p - in.a - ae * h));
		let q = p - in.b;
		let local = vec2f(dot(q, vec2f(-in.axis.y, in.axis.x)), -dot(q, in.axis));
		let arrow = coverage(-headDistance(local, vec2f(in.extent.y, tip)));
		stroke = max(line, arrow);
	} else {
		let q = p - in.a;
		let local = vec2f(dot(q, in.axis), dot(q, vec2f(-in.axis.y, in.axis.x)));
		var sd = length(local) - in.extent.x;
		if (in.kind == 0u) {
			let e = abs(local) - in.extent;
			sd = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
		}
		// The outline on the edge, centred on it, and its halo either side; the fill inside it, under the outline.
		stroke = coverage(halfWidth - abs(sd));
		ring = coverage(halfWidth + halo - abs(sd));
		fill = coverage(-sd) * in.line.y;
	}
	// The stroke over its halo over the fill, premultiplied: the halo covers what the ring holds past the stroke.
	let s = stroke * in.colour.a;
	let h = select(0.0, max(ring - stroke, 0.0) * in.line.w, halo > 0.0);
	let edge = s + h;
	let alpha = edge + fill * (1.0 - edge);
	let rgb = in.colour.rgb * s + sh.halo.rgb * h + in.colour.rgb * fill * (1.0 - edge);
	return vec4f(rgb, alpha);
}
