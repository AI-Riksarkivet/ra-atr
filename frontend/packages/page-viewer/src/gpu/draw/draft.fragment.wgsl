{
	// Every distance here is a count of device pixels from the pixel's centre; nothing is discarded.
	let p = in.position.xy;
	let halfWidth = in.halfWidth;
	var stroke = 0.0;
	var fill = 0.0;
	if (in.kind == 2u) {
		// A segment of a path, as far as it is the segment nearest the pixel.
		stroke = coverage(halfWidth - ownDistance(p, in.index, 2.0 * halfWidth + 2.0));
	} else {
		let q = p - in.a;
		let local = vec2f(dot(q, in.axis), dot(q, vec2f(-in.axis.y, in.axis.x)));
		var sd = length(local) - in.extent.x;
		if (in.kind == 0u) {
			let e = abs(local) - in.extent;
			sd = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
		}
		// The outline centred on the edge, over the inside.
		stroke = select(0.0, coverage(halfWidth - abs(sd)), halfWidth > 0.0);
		fill = coverage(-sd);
	}
	let s = stroke * in.stroke.a;
	let f = fill * in.fill.a * (1.0 - s);
	return vec4f(in.stroke.rgb * s + in.fill.rgb * f, s + f);
}
