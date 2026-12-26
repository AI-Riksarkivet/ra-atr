{
	// The texel the fragment falls on, counted from the texture's top left; texel (i, j) covers [i, i+1) x [j, j+1),
	// the grid the tools place points on.
	let size = vec2f(textureDimensions(tex));
	let t = in.uv * size;
	// How many texels one screen pixel spans along each texel axis, from both screen directions, so the test below
	// holds whichever way the picture is turned.
	let span = max(fwidth(t), vec2f(1e-6));
	// Magnified past 2x: each texel drawn whole, its edge feathered over one screen pixel (sharp bilinear: the
	// coordinate is held at the texel's centre and moved to the next centre across one screen pixel at the seam);
	// under deterministic coverage, the texel's own colour to its edge.
	let seam = floor(t + vec2f(0.5));
	var sharp = seam + clamp((t - seam) / span, vec2f(-0.5), vec2f(0.5));
	if (view.deterministic == 1u) {
		sharp = floor(t) + vec2f(0.5);
	}
	let near = textureSampleLevel(tex, smp, sharp / size, 0.0);
	// Otherwise the sampler: bilinear at the texture's own level, trilinear across its mipmaps when drawn smaller. One
	// such sample blurs over twice the pixel's width, so a smaller picture is sampled four times within the pixel, each
	// time from a level finer by one: not at all at the texture's own size, wholly from half of it (`less`).
	let less = clamp(log2(max(span.x, span.y)), 0.0, 1.0);
	let across = dpdx(in.uv) * less / 8.0;
	let down = dpdy(in.uv) * less / 8.0;
	let far = (textureSampleBias(tex, smp, in.uv + across + 3.0 * down, -less)
		+ textureSampleBias(tex, smp, in.uv - across - 3.0 * down, -less)
		+ textureSampleBias(tex, smp, in.uv + 3.0 * across - down, -less)
		+ textureSampleBias(tex, smp, in.uv - 3.0 * across + down, -less)) / 4.0;
	let c = select(far, near, max(span.x, span.y) < 0.5);
	// The texture is sRGB, so the samples are linear light: encoded again for the sliders, which work on encoded values
	// as the canvas shows them.
	let rgb = adjusted(toEncoded(c.rgb));
	return vec4f(rgb * c.a, c.a);
}
