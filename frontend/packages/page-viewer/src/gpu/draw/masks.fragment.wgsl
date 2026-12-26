{
	// Read no nearer the slot's edge than a texel's centre, so the filter never reaches a neighbour on the page.
	let uv = clamp(in.texel, in.low, in.high) / vec2f(textureDimensions(atlas));
	let covered = textureSampleLevel(atlas, smp, uv, in.page, 0.0).r;
	let a = covered * in.colour.a;
	return vec4f(in.colour.rgb * a, a);
}
