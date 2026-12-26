(style: vec2u) -> vec4f {
	// A row's colour and its layer's opacity, the share each part's alpha is drawn at: the highlight's, whole, while it is
	// selected or under the pointer, else its own.
	if ((style.y & 6u) != 0u) {
		return vec4f(sh.highlight.rgb, 1.0);
	}
	return unpack4x8unorm(style.x);
}
