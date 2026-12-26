{
	// One corner of a fill's triangle: the first point of the segment record it indexes.
	let record = records[in.vi];
	let style = styles[record.row];
	let flags = style.y & 0xffu;
	let fromDelta = ((record.packed >> 8u) & 1u) == 1u;
	// Hidden, or drawn by the delta batch instead: every corner outside the canvas, so nothing is drawn.
	if ((flags & 1u) != 0u || ((flags & 32u) != 0u && !fromDelta)) {
		return Out(vec4f(2.0, 2.0, 0.0, 1.0), vec4f(0.0));
	}
	let at = toDevice(record.p0);
	let clip = vec4f(at.x / view.resolution.x * 2.0 - 1.0, 1.0 - at.y / view.resolution.y * 2.0, 0.0, 1.0);
	let own = rowColour(style);
	// Dimmed: the place a dragged shape left.
	let alpha = own.a * select(sh.fillAlpha, sh.fillAlpha * sh.dimAlpha, (flags & 16u) != 0u);
	return Out(clip, vec4f(own.rgb * alpha, alpha));
}
