(p: vec2f) -> vec2f {
	// A point of the picture, as image units, to device pixels from the canvas's top left.
	let css = pv.origin + pv.axisX * p.x + pv.axisY * p.y;
	return css * (view.resolution / view.size);
}
