(lin: vec3f) -> vec3f {
	// The sRGB transfer function, linear light to encoded values.
	let low = lin * 12.92;
	let high = 1.055 * pow(max(lin, vec3f(0.0)), vec3f(1.0 / 2.4)) - vec3f(0.055);
	return select(high, low, lin <= vec3f(0.0031308));
}
