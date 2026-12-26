{
	// One corner of a path's fill: the point it indexes, a record's near end or (an odd index) its far one.
	let record = records[in.vi >> 1u];
	let point = select(record.p0, record.p1, (in.vi & 1u) == 1u);
	let at = toDevice(point);
	let clip = vec4f(at.x / view.resolution.x * 2.0 - 1.0, 1.0 - at.y / view.resolution.y * 2.0, 0.0, 1.0);
	let colour = unpack4x8unorm(record.fill);
	return Out(clip, vec4f(colour.rgb * colour.a, colour.a));
}
