/**
 * Decode RTMDet output: cls_scores [1, 8400, C] + bbox_preds [1, 8400, 4]
 * bbox_preds are distances (left, top, right, bottom) from anchor centers.
 * Strides: 80x80 grid (stride 8), 40x40 grid (stride 16), 20x20 grid (stride 32).
 */

export interface LayoutRegion {
	label: string;
	confidence: number;
	x: number;
	y: number;
	w: number;
	h: number;
}

function sigmoid(x: number): number {
	return 1 / (1 + Math.exp(-x));
}

function generateAnchors(inputSize: number): { cx: number; cy: number; stride: number }[] {
	const strides = [8, 16, 32];
	const anchors: { cx: number; cy: number; stride: number }[] = [];
	for (const stride of strides) {
		const gridSize = inputSize / stride;
		for (let y = 0; y < gridSize; y++) {
			for (let x = 0; x < gridSize; x++) {
				anchors.push({
					cx: x * stride,
					cy: y * stride,
					stride,
				});
			}
		}
	}
	return anchors;
}

interface Box {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	score: number;
	idx: number;
}

const area = (box: Box): number => (box.x2 - box.x1) * (box.y2 - box.y1);

/** What two boxes have in common. */
const shared = (a: Box, b: Box): number =>
	Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) *
	Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));

/** So much of a box lies in a larger one when they are taken for one region. */
const MOSTLY = 0.6;

/**
 * The model often gives a page's whole text and beside it some paragraphs of the same text. Each line would be read
 * twice: the larger box takes in the smaller, and grows by what the smaller has outside it.
 */
function joined(boxes: readonly Box[]): Box[] {
	const whole: Box[] = [];
	for (const box of [...boxes].sort((a, b) => area(b) - area(a))) {
		const around = whole.find((other) => shared(box, other) > MOSTLY * area(box));
		if (!around) {
			whole.push({ ...box });
			continue;
		}
		around.x1 = Math.min(around.x1, box.x1);
		around.y1 = Math.min(around.y1, box.y1);
		around.x2 = Math.max(around.x2, box.x2);
		around.y2 = Math.max(around.y2, box.y2);
		around.score = Math.max(around.score, box.score);
	}
	return whole;
}

function nms(boxes: Box[], iouThreshold: number): number[] {
	const sorted = [...boxes].sort((a, b) => b.score - a.score);
	const keep: number[] = [];

	for (const box of sorted) {
		let dominated = false;
		for (const keptIdx of keep) {
			const kept = boxes.find((b) => b.idx === keptIdx)!;
			const inter = shared(box, kept);
			const iou = inter / (area(box) + area(kept) - inter);
			if (iou > iouThreshold) {
				dominated = true;
				break;
			}
		}
		if (!dominated) keep.push(box.idx);
	}
	return keep;
}

export function parseRTMDetOutput(
	clsScores: Float32Array, // [1, 8400, numClasses]
	bboxPreds: Float32Array, // [1, 8400, 4]
	numAnchors: number,
	numClasses: number,
	inputSize: number,
	resizeScale: number, // scale used to resize original → inputSize
	picture: { width: number; height: number }, // the original
	confThreshold: number,
	iouThreshold: number,
	labels: string[],
): LayoutRegion[] {
	const anchors = generateAnchors(inputSize);
	const invScale = 1 / resizeScale; // map from resized space back to original

	// Class 0 = TextRegion (the only trained class)
	const classIdx = 0;

	const candidates: Box[] = [];

	for (let i = 0; i < numAnchors; i++) {
		const score = sigmoid(clsScores[i * numClasses + classIdx]);
		if (score < confThreshold) continue;

		const anchor = anchors[i];
		const left = bboxPreds[i * 4];
		const top = bboxPreds[i * 4 + 1];
		const right = bboxPreds[i * 4 + 2];
		const bottom = bboxPreds[i * 4 + 3];

		// Cut at the picture's edges before they are compared: of a wide or a tall picture the model also sees the
		// padding, and two boxes of one region that reach differently far into it would both be kept.
		const x1 = Math.max(0, (anchor.cx - left) * invScale);
		const y1 = Math.max(0, (anchor.cy - top) * invScale);
		const x2 = Math.min(picture.width, (anchor.cx + right) * invScale);
		const y2 = Math.min(picture.height, (anchor.cy + bottom) * invScale);
		if (x2 <= x1 || y2 <= y1) continue;

		candidates.push({ x1, y1, x2, y2, score, idx: candidates.length });
	}

	const keepIndices = nms(candidates, iouThreshold);

	return joined(keepIndices.map((idx) => candidates[idx]))
		.map((det) => {
			return {
				label: labels[classIdx] ?? 'text_region',
				confidence: det.score,
				x: det.x1,
				y: det.y1,
				w: det.x2 - det.x1,
				h: det.y2 - det.y1,
			};
		})
		.sort((a, b) => a.y - b.y || a.x - b.x);
}
