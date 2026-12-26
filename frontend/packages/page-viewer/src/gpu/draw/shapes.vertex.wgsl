{
	// Six vertices a record: one quad around it, wide enough for its stroke and a pixel's feather.
	let index = in.vi / 6u;
	let record = records[index];
	let corner = in.vi % 6u;
	let xs = array<f32, 6>(-1.0, 1.0, -1.0, -1.0, 1.0, 1.0);
	let ys = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
	var kind = record.packed & 0xffu;
	let none = Out(vec4f(2.0, 2.0, 0.0, 1.0), 0u, 0u, vec2f(0.0), vec2f(0.0), vec2f(1.0, 0.0), vec2f(0.0), vec4f(0.0), vec4f(0.0));
	let dpr = view.resolution.x / view.size.x;
	var colour = sh.linkColour;
	var halfWidth = sh.linkPx * 0.5 * dpr;
	var extent = vec2f(sh.headLength, sh.headHalf) * dpr;
	var fillAlpha = sh.fillAlpha;
	var halo = 0.0;
	var haloAlpha = sh.halo.a;
	// A box's centre and half size, and its turn.
	var centre = record.p0;
	var half = record.p1;
	var turn = bitcast<f32>(record.extra);
	if (kind == 4u) {
		// A track's stretch, as its start's record (its end's draws nothing): its box at the playhead, moving along a
		// straight line from the start's box to the end's over the units [begins, ends), and none outside them. The times
		// are subtracted as whole numbers before anything is a float (`#lib/gpu/core/time-offset.wgsl`). No comment of this body may
		// hold the bare word that names the vertex's input: TypeGPU reads it as that external.
		if (index % 2u == 1u) {
			return none;
		}
		let end = records[index + 1u];
		let begins = vec2u(record.extra, record.first);
		let ends = vec2u(end.extra, end.first);
		let since = offset(playhead, begins, 0.0);
		let held = ((record.packed >> 8u) & 4u) != 0u;
		if (since < 0.0 || (!held && offset(playhead, ends, 0.0) >= 0.0)) {
			return none;
		}
		let f = select(clamp(since / offset(ends, begins, 0.0), 0.0, 1.0), 0.0, held);
		let corner0 = mix(record.p0, end.p0, f);
		let size = mix(record.p1, end.p1, f);
		half = size * 0.5;
		centre = corner0 + half;
		turn = 0.0;
		kind = 0u;
	}
	if (kind != 3u) {
		let style = styles[record.row];
		let flags = style.y & 0xffu;
		let fromDelta = ((record.packed >> 8u) & 1u) == 1u;
		let stretch = (record.packed & 0xffu) == 4u;
		// Hidden; drawn by the delta batch instead; or a track's keyframe, drawn by its stretches alone: a degenerate
		// triangle outside the canvas.
		if ((flags & 1u) != 0u || (!stretch && (((flags & 32u) != 0u && !fromDelta) || (flags & 64u) != 0u))) {
			return none;
		}
		let own = rowColour(style);
		let worked = (flags & 6u) != 0u;
		// Under the pointer it is at least as strong as by default, however faint the outlines are.
		colour = vec4f(own.rgb, own.a * select(sh.strokeAlpha, max(sh.strokeAlpha, sh.leastStrokeAlpha), worked));
		fillAlpha = fillAlpha * own.a;
		halfWidth = sh.strokePx * 0.5 * dpr;
		extent = vec2f(0.0);
		// A model's proposal: a thinner, lighter, opaque outline, edged each side by a dark halo, so it reads on a light
		// picture (by its halo) and on a dark one (by its own colour). Each is kept at least a few device pixels wide, so
		// it holds a contrast of three to one wherever its edge falls on the pixel grid.
		if ((flags & 8u) != 0u) {
			let seen = own.a * select(sh.proposalAlpha, 1.0, worked);
			halfWidth = max(halfWidth * sh.proposalWidth, sh.proposalMinPx * 0.5);
			colour = vec4f(mix(colour.rgb, vec3f(1.0), sh.proposalLight), seen);
			halo = max(sh.haloPx * dpr, sh.haloMinPx);
			haloAlpha = haloAlpha * seen;
		}
		// Selected: opaque and wider, so it reads above the shapes drawn after it.
		if ((flags & 2u) != 0u) {
			halfWidth = sh.strokePx * 0.5 * dpr * sh.selectWidth;
			halo = 0.0;
			colour = vec4f(sh.highlight.rgb, 1.0);
		}
		// Dimmed: the place a dragged shape left.
		if ((flags & 16u) != 0u) {
			colour = vec4f(colour.rgb, colour.a * sh.dimAlpha);
			fillAlpha = fillAlpha * sh.dimAlpha;
		}
	}
	var pad = halfWidth + halo + 1.0;
	let a = toDevice(centre);
	var b = vec2f(0.0);
	var axis = vec2f(1.0, 0.0);
	var at = vec2f(0.0);
	if (kind == 2u || kind == 3u) {
		// A segment, round at both ends, or a link and its arrowhead: a quad from one end to the other.
		if (kind == 3u) {
			pad = max(halfWidth, extent.y) + 1.0;
		}
		b = toDevice(record.p1);
		let along = b - a;
		let size = length(along);
		axis = select(vec2f(1.0, 0.0), along / size, size > 1e-6);
		let normal = vec2f(-axis.y, axis.x);
		let end = select(a - axis * pad, b + axis * pad, xs[corner] > 0.0);
		at = end + normal * (ys[corner] * pad);
	} else {
		if (kind == 1u) {
			// A keypoint: a circle of a size on screen.
			extent = vec2f(sh.pointPx * dpr);
		} else {
			// A box, turned about its centre: its own axes on screen, and its half size along them.
			let c = cos(turn);
			let s = sin(turn);
			let u = (pv.axisX * c + pv.axisY * s) * dpr;
			let v = (pv.axisY * c - pv.axisX * s) * dpr;
			let lu = length(u);
			axis = select(vec2f(1.0, 0.0), u / lu, lu > 1e-12);
			extent = half * vec2f(lu, length(v));
		}
		let normal = vec2f(-axis.y, axis.x);
		at = a + axis * (xs[corner] * (extent.x + pad)) + normal * (ys[corner] * (extent.y + pad));
	}
	let clip = vec4f(at.x / view.resolution.x * 2.0 - 1.0, 1.0 - at.y / view.resolution.y * 2.0, 0.0, 1.0);
	return Out(clip, kind, index, a, b, axis, extent, colour, vec4f(halfWidth, fillAlpha, halo, haloAlpha));
}
