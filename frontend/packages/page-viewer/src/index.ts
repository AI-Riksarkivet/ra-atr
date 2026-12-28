/** The stages, which draw a page and a scan with WebGPU. What does without that code is in `light.ts`. */
export { acquireGpu } from './gpu/core/host.ts';
export { PageFocus } from './viewer/focus.svelte.ts';
export { foundOn, pointedOutOn } from './viewer/found.ts';
export {
	AS_DESIGNED,
	pageMarks,
	textSize,
	type CellRef,
	type Found,
	type MarkLook,
	type Only,
	type Shown,
	type WordRef,
} from './viewer/marks.ts';
export type { PageTarget } from './viewer/page-marks.ts';
export { default as PageStage, type Boxes, type Tool } from './viewer/PageStage.svelte';
export { targetOf } from './viewer/target.ts';
export { default as ScanStage, type ScanMark, type ScanWording } from './viewer/ScanStage.svelte';
export type { StageWording } from './wording.ts';
