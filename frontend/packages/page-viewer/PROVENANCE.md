# Where this package comes from

The picture with its zoom and pan, and all that draws on the graphics card, are copied from the workbench
(https://github.com/AI-Riksarkivet/workbench, Apache-2.0), commit `38358526d3780f6ff619269a507ab3dc954c9515`
(23 December 2026), folder `frontend/app/src/lib`. A copied file has the same path under `src` here as under that
folder there.

What is drawn over the page, how the page lies on the stage, and the drawing without WebGPU are this project's own:
`viewer/`, `look/`, `wording.ts` and `index.ts`.

## Unchanged

Every file in `gpu/`, `media/` and `shell/`, `element-size.ts` and `next-task.ts`, but for those in the table below. Of
`shell/shortcuts.svelte.ts` the parts are used that say which key was pressed and how a key is printed, by the app too;
what an open page offers to the workbench's own sheet of shortcuts is not.

The formatter and the linter run over these files as over the workbench's. The check for unused code passes over
their exports (`frontend/knip.json`), so that a newer copy can be put in their place.

## Changed

| File                                                                    | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gpu/core/host.ts`                                                      | asks up to three times for the graphics card: a browser that has only just been started may say twice that it has none                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `gpu/core/shaders.ts`                                                   | the shaders are found from this file's own folder: a package has no `/src/lib`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `gpu/perf.ts`                                                           | without the readings of the workbench's store of Arrow answers; `showPerf` turns the frame rate on and off while the app runs                                                                                                                                                                                                                                                                                                                                                                                                             |
| `gpu/labels/masks.ts`                                                   | written anew: the types that the shape layer names, and a frame without masks. The workbench paints brush masks from Arrow tables, and no reader here gives a mask                                                                                                                                                                                                                                                                                                                                                                        |
| `media/image/ImageView.ts`                                              | also places the picture that is drawn without WebGPU; takes a picture that its address holds (`data:`) from there instead of fetching it; when the stage gets another size, a moved picture leaves no part of it empty, or is fitted anew where it has room. A step of the zoom or of the arrow keys is eased, a page that is let go of while it moves rolls out, and one that is gone to is flown to (`viewer/motion.ts`); two fingers zoom and move the page at once; it can be zoomed out to 5 %, or to half the size at which it fits |
| `media/image/picture-decode.ts`, `media/image/picture-decode.worker.ts` | where no worker can be started, as in the frame that a chat shows an app in, the page's own thread decodes; what both do is in `picture-decode.job.ts`                                                                                                                                                                                                                                                                                                                                                                                    |
| `media/image/picture.ts`                                                | draws from the picture's pixels too, where the page may not show an `<img>` that it made itself (`still.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `media/image/ImageStage.svelte`                                         | `flat` draws without WebGPU; `onshown` says that a picture is shown; the stage is handed over with the first picture that is there (see below), before `onshown` says so; it is drawn again after the page was printed; a key that what floats over it has taken moves nothing; the words come in through `wording`; `beforeZoom` and `besideZoom` bring controls of the holder's own; the browser suite's hooks are left out                                                                                                             |
| `media/image/ZoomControls.svelte`                                       | the words come in through `wording`; the whole page is asked for in a word, not with an icon; `children` are buttons of the holder's own; a button's key is in `aria-keyshortcuts` and not in a `title`, so that the app's tooltip and a screen reader both have it; on a phone held upright it shows neither the scale nor 1:1                                                                                                                                                                                                           |
| `media/image/picture.fragment.wgsl`                                     | a picture drawn smaller than it is takes four samples a pixel instead of one (see below)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `viewer/chip-width.ts`                                                  | the workbench's `canvas/chip-width.ts` with another comment                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

**The stage's start.** The workbench hands its stage over (`onready`) only if the first picture is still the one asked
for when it has loaded. When another page is asked for before that, it never does, and nothing is drawn over any page
until the stage is made anew. Here it is handed over with whichever picture is shown first. The fault is the
workbench's too.

**The picture made smaller.** One sample from the mipmaps blurs over twice a pixel's width, so a page that is fitted to
its window, the size it is mostly read at, came out soft. A page of 3039 × 5400 pixels drawn at 13 % lay 6.1 of 255 from
the exact average of what is under each pixel (root mean square), and lies 2.5 from it with four samples; at 41 % and
more it is within 1.1. Drawn at its own size or larger it is the workbench's picture. The workbench could take this over
as it is.

## This project's own

In `media/image/`: `still.ts`, a picture as an `<img>` or as pixels, and `picture-decode.job.ts`, with their tests. In
`look/`: the menu that says which layers are drawn over a page, in which colours and how opaque; its colour picker comes
from Baby UI (`THIRD_PARTY.md`).

| In `viewer/`                                                         | What it is                                                                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `PageStage.svelte`, `page-marks.ts`, `marks.ts`                      | a page with what was read on it: which marks are drawn (regions, lines, words, attention), and how             |
| `view.ts`                                                            | where the page lies on the stage, how it comes from one place to another, and which names of regions have room |
| `motion.ts`                                                          | the page on its way: eased, rolling or flying                                                                  |
| `block-colours.ts`, `BlockSketch.svelte`                             | the colour of each kind of region (the hues are the workbench's), and a page in small                          |
| `glow.ts`, `glow-layer.ts`, `glow.pipeline.ts`, `glow.fragment.wgsl` | where the model looked, drawn as light on the page                                                             |
| `ScanStage.svelte`                                                   | a scan with the cut and the frame that make its pages                                                          |
| `Frame.svelte`, `Handle.svelte`, `frame.ts`, `follow.ts`             | a box over the picture that is pulled by its edges and corners, with the pointer or the keys                   |
| `flat-picture.ts`                                                    | the picture and its marks on a 2D canvas, without WebGPU                                                       |
| `focus.svelte.ts`                                                    | what is pointed at and chosen, for the stage and the text beside it alike                                      |
| `target.ts`, `found.ts`                                              | what a click in the text means, and where what is searched for, or pointed out, is marked                      |

## Patched dependencies

TypeGPU and Bits UI are patched as in the workbench, Bits UI with one change more: see `frontend/patches/README.md`.

## Taking a newer workbench

Copy the unchanged files again (some of their tests are left out here: those of what no page of ra-atr draws, as circles,
paths, brush masks and shapes that are being edited), carry the changes in the table over to the changed ones, and update
the commit above. Then run `bun run check` and `bun run test` in this package, and look at a page in a browser with
WebGPU and in one without.
