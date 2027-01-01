/**
 * What belongs to the view of a page and draws nothing with WebGPU: its keys, the colours of its marks, a sketch of its
 * blocks. An app that needs only these at its start does not load the stages with them (`index.ts`).
 */
export { perfEnabled, showPerf, startPerf } from './gpu/perf.ts';
export { default as KindMark } from './look/KindMark.svelte';
export { marksFrom, type KeptMarks } from './look/look.ts';
export { default as MarksMenu } from './look/MarksMenu.svelte';
export { AS_DESIGNED } from './viewer/marks.ts';
export { AT_FIRST, MARKS, marksOf, shownOn, turned, type Marks } from './look/shown.ts';
export { LOOK_WORDS } from './look/words.ts';
export { default as SwatchPicker } from './look/SwatchPicker.svelte';
export { STAGE_KEYS } from './media/media-keys.ts';
export { ariaKeys, pressed, printed, type Shortcut } from './shell/shortcuts.svelte.ts';
export { blockColour, HUES } from './viewer/block-colours.ts';
export { default as BlockSketch } from './viewer/BlockSketch.svelte';
export { AS_IT_IS, cssFilter, type Adjust } from './viewer/flat-picture.ts';
