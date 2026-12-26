{
	// Two triangles over the picture's own units, from (0, 0) to its size, placed on the canvas by the stage's matrix
	// and offset; the corner is also the texture coordinate, 0 to 1 across the picture.
	let xs = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
	let ys = array<f32, 6>(0.0, 0.0, 1.0, 1.0, 0.0, 1.0);
	let corner = vec2f(xs[in.vi], ys[in.vi]);
	let units = corner * pv.size;
	let css = pv.origin + pv.axisX * units.x + pv.axisY * units.y;
	let position = vec4f(css.x / view.size.x * 2.0 - 1.0, 1.0 - css.y / view.size.y * 2.0, 0.0, 1.0);
	return Out(position, corner);
}
