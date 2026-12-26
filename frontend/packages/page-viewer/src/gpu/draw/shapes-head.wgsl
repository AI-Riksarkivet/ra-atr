(p: vec2f, q: vec2f) -> f32 {
	// The signed distance to an isosceles triangle, negative inside, with its tip at the origin and its base q.y along
	// +y, q.x either side (Inigo Quilez's): p is a pixel's distance across the axis (any sign) and back along it.
	let w = vec2f(abs(p.x), p.y);
	let a = w - q * clamp(dot(w, q) / dot(q, q), 0.0, 1.0);
	let b = w - q * vec2f(clamp(w.x / q.x, 0.0, 1.0), 1.0);
	let s = -sign(q.y);
	let d = min(vec2f(dot(a, a), s * (w.x * q.y - w.y * q.x)), vec2f(dot(b, b), s * (w.y - q.y)));
	return -sqrt(d.x) * sign(d.y);
}
