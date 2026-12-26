(p: vec2f, r: u32, reach: f32) -> f32 {
	// How far p is from segment r when r is the segment of its path nearest to p, else a distance no stroke reaches: a
	// pixel two segments of a path cover is drawn by one of them, so a translucent join is no darker than its segments.
	// A tie goes to the lower record. The neighbours asked are those up to a reach along the path either way (eight at
	// the most), the reach being as far apart as two segments covering one pixel can be: further along, a path that
	// comes back is drawn over itself, as two shapes are. Every distance compared is made by the one call below, so two
	// fragments of one pixel compare the same numbers.
	let record = records[r];
	let n = record.extra;
	let first = record.first;
	let closed = ((record.packed >> 8u) & 2u) != 0u;
	let k = r - first;
	var ahead = k;
	var behind = k;
	var aheadGap = 0.0;
	var behindGap = 0.0;
	var aheadOn = true;
	var behindOn = true;
	var best = r;
	var bestDistance = 3.0e38;
	for (var s = 0u; s <= 16u; s = s + 1u) {
		let forward = (s & 1u) == 1u;
		var other = k;
		if (s > 0u) {
			if ((s + 1u) / 2u >= n || (!aheadOn && !behindOn)) {
				break;
			}
			if (forward) {
				if (!aheadOn) {
					continue;
				}
				if (ahead + 1u < n) {
					ahead = ahead + 1u;
				} else if (closed) {
					ahead = 0u;
				} else {
					aheadOn = false;
					continue;
				}
				other = ahead;
			} else {
				if (!behindOn) {
					continue;
				}
				if (behind > 0u) {
					behind = behind - 1u;
				} else if (closed) {
					behind = n - 1u;
				} else {
					behindOn = false;
					continue;
				}
				other = behind;
			}
		}
		let at = segmentAt(p, first + other);
		if (at.x < bestDistance || (at.x == bestDistance && first + other < best)) {
			best = first + other;
			bestDistance = at.x;
		}
		if (s > 0u) {
			if (forward) {
				aheadGap = aheadGap + at.y;
				aheadOn = aheadGap < reach;
			} else {
				behindGap = behindGap + at.y;
				behindOn = behindGap < reach;
			}
		}
	}
	return select(3.0e38, bestDistance, best == r);
}
