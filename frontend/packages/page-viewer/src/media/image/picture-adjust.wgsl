(c: vec3f) -> vec3f {
	// Saturation against Rec. 709 luma, then contrast about mid grey, then brightness as a gain: the order of the
	// colour matrix this replaces, so brightness and contrast draw as they did. Clamped once, at the end.
	let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
	var v = mix(vec3f(luma), c, adj.saturation);
	v = (v - vec3f(0.5)) * adj.contrast + vec3f(0.5);
	v = v * adj.brightness;
	return clamp(v, vec3f(0.0), vec3f(1.0));
}
