export { acquireGpu } from './gpu/core/host.ts';
export { perfEnabled, showPerf, startPerf } from './gpu/perf.ts';
export { default as KindMark } from './look/KindMark.svelte';
export { marksFrom, type KeptMarks } from './look/look.ts';
export { default as MarksLook } from './look/MarksLook.svelte';
export { MARKS, marksOf, nearest, shownOn, type Marks } from './look/shown.ts';
export { default as SwatchPicker } from './look/SwatchPicker.svelte';
export { STAGE_KEYS } from './media/media-keys.ts';
export { ariaKeys, pressed, printed, type Shortcut } from './shell/shortcuts.svelte.ts';
export { blockColour, HUES } from './viewer/block-colours.ts';
export { default as BlockSketch } from './viewer/BlockSketch.svelte';
export { cssFilter, type Adjust } from './viewer/flat-picture.ts';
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
export { default as PageStage, AS_IT_IS, type Boxes, type Tool } from './viewer/PageStage.svelte';
export { targetOf } from './viewer/target.ts';
export { default as ScanStage, type ScanMark, type ScanWording } from './viewer/ScanStage.svelte';
export type { StageWording } from './wording.ts';
