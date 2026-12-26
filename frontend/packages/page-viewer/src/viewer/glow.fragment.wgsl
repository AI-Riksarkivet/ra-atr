{
	// The stronger of the two glows. What is drawn here is multiplied with the picture, as the ink of a marker pen lies
	// on paper: where nothing glows it is white and changes nothing, and dark writing stays dark.
	let height = max(textureSample(everyTexture, smp, in.uv).r * dye.every, textureSample(litTexture, smp, in.uv).r * dye.lit);
	return vec4f(mix(vec3f(1.0), dye.colour, height), 1.0);
}
