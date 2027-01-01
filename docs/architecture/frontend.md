# The App

How the app is built: its modules, what it keeps, how it shows a page, and what it does when something breaks. How the
models read is in [The Models That Read](readers.md).

## Overview

It is a SvelteKit 3 single-page app (Svelte 5). It builds to static files with one `index.html`, which answers every
address, so it runs from any web server. The same files are the inside of the [desktop app](#the-desktop-app).

`frontend/` is a bun workspace: the app, and the packages it is built on. A package is used as source, so there is nothing
to build between a change in one and the app.

| In `frontend/` | What it is |
|---|---|
| `app/` | ra-atr, the app |
| `packages/document/` | `@ra-atr/document`: a page with what was read on it, and the files that it is written to and read from |
| `packages/reading/` | `@ra-atr/reading`: asking a server, understanding its answer, and which pages a scan shows |
| `packages/page-viewer/` | `@ra-atr/page-viewer`: a page and what was read on it, drawn with WebGPU |
| `patches/` | Two packages that are used with a change of ours, and why |

| It is made with | For |
|---|---|
| SvelteKit 3, Svelte 5 | App and UI framework; its options are in `app/vite.config.ts` |
| [`@ui-kit/core`](https://github.com/AI-Riksarkivet/ui) | Riksarkivet's design system: components, tokens, themes |
| Tailwind CSS 4 | Styling, on the design system's tokens |
| TypeGPU | The page viewer's WebGPU code |
| ONNX Runtime Web | The models in the browser, on WebGPU or in WebAssembly |
| Tauri 2 | The desktop app's window |
| Bun | Package manager and script runner |

All paths below are in `frontend/app/src/lib`, unless they begin with a package's name.

## How a page is read

Everything goes through three modules that hold the app's state:

``` mermaid
flowchart LR
  reading["reading<br>the queue"]
  library["library<br>volumes and pages"]
  engine["engine<br>a model or a server"]
  reading -->|1. the page's picture| engine
  engine -->|2. its text, while it comes| reading
  reading -->|3. written on the page| library
```

- **`library/library.svelte.ts`** holds the open volumes. A page is one reactive object for as long as its volume is open.
  Whoever changes it says so with `library.changed(page)`, which keeps it in IndexedDB. All windows of the app tell each
  other what they have written, so that none writes over another's corrections (`library/other-windows.ts`).
- **`library/edits.svelte.ts`** makes a person's changes and takes them back. Plain functions beside it say what becomes of
  a line's words, their places and their certainty when it is corrected (`changed-lines.ts`), divided or joined
  (`line-parts.ts`). While a page is read again, its former text is held beside the new one, and comes back with its
  corrections if the reading fails. The order of a page's regions (`page.groups`) is the order in which they are read, and
  that of all files. If a person has said what a region is, it says so (`kindByHand`), and a model that reads the region
  again does not change it.
- **A word replaced in the whole volume** (`edits.replace`) is one step on each of its pages, and these steps know that they
  belong together. Undo on any of the pages, or in the gallery, takes them all back, but only where the step is the last
  change of its page: on the others it would go over what came later, so there it waits its turn. What is asked for holds
  the text of each line as the person has seen it, and a line that says something else by then is left alone. The rest of
  such a line has not been read by anybody (`partly`), so what the model doubted there stays in doubt.
- **`library/versions.ts`** knows the other texts of a page. The page's record lists them, and each text is fetched when it
  is compared or used.
- **`engine/reading.svelte.ts`** is the queue. It takes what a person asks for (a page, a volume, a drawn region) and gives
  it to the engine, as many at once as that reads at once. `engine/page-status.ts` says from a page alone whether it is
  unread, read, read in part or failed, so that every part of the app says the same. `engine/outcome.svelte.ts` adds what
  its scan says: that it is a cover, or that there is no picture to read (`library.hasNoPicture`).
- **`engine/engine.svelte.ts`** is the one that reads. It is loaded when it is first needed (`ready`). Choosing another
  frees what the one before held.
- **`engine/fit.ts`** says before a download how well a model goes with this computer. A browser tells whether it can use a
  graphics card, whose that is, and the computer's memory in coarse steps. The desktop app on Linux and macOS asks the
  system for the memory instead (`memory.ts`). How much room the card has can only be tried: the app asks for the least
  that the model gets by with, and gives it back. How long a page takes comes from the pages read here
  (`engine/pace.ts`), and before there are any from [our measurements](../getting-started/configuration.md#what-a-model-needs).

An engine gives one of two things, and the rest of the app is told which (`engine.gives`):

| | `lines` | `blocks` |
|---|---|---|
| Read by | the line models: regions, then lines, then the text of each line | a page reader: the whole page at once |
| In the browser | Swedish Lion, Tridis, MiniCPM-OCR | Swemotron-HTR and Nemotron |
| On a server | one that speaks the workbench's model protocol (`model-protocol.ts` in `@ra-atr/reading`), or this project's own GPU server (`gpu-client.ts`) | one with OpenAI's API and a model that reads pictures (`endpoint.ts` in `@ra-atr/reading`); or Anthropic (`claude.ts` there) |
| Places | a box for every line | a box and a kind for every region; from some models on a server not even that |

What asks a server is in `@ra-atr/reading`, which knows nothing of a window: a program without one can read pages with it
too.

- **The next page is ready when this one is done.** While a page is read, the next scan is fetched, looked at and cut up for
  the model in a worker of its own (`reader/ahead.ts`). At most two are held ready, as each takes about 30 MB.
- **A server with a page reader gets four pages at once** (`engine.atOnce`), because most of the time there is waiting. Each
  time that it answers that it is busy it gets one fewer.
- **Claude is asked through Anthropic's own library**, which is loaded when somebody chooses Claude and not before. The key
  is kept in `sessionStorage`, so that it goes with the window, and is sent to nobody else. Claude gives places in pixels
  of the picture that it sees, so the picture is made small enough before it is sent.
- **Text is not lost to a reading.** What stands on a page stays until the new text is there. A whole page that is read again
  keeps its former text as a version. A region or a line leaves none, so the app asks first if a person has corrected
  something there (`workspace/read.ts`, which every button that reads goes through).

### What a page is

The types are in `types.ts` and in `@ra-atr/document`:

- **`ImageDocument`** is a page: the scan that it comes from and which part of it (`part`), its lines and regions, what was
  asked for on it (`reads`), and its other texts (`versions`).
- **`LineGroup`** is a region: its kind, its rectangle, and the ids of its lines in the order of reading.
- **`Line`** is a line with its text, how sure the model was, and what a person did with it: `edited`, `checked`,
  `takenFrom`. `read` still holds what the model had read there. A row of a table is one line, with tabs between its cells.
- **`LineWord`** is a word of a line. It never changes: a line gets a new list of words instead. These lists are frozen
  (`library/plain.ts`), so that Svelte watches each as one thing. While it watched every word that had been looked at, the
  window held four times as much memory after a volume of 1,000 pages had been saved.

A page reader does not say where a line stands. The `bbox` of such a line is the rectangle of its region, and nothing may
draw or export it as the line's own.

### The workers

What takes long runs beside the window, so that it stays usable:

| Worker | What it does |
|---|---|
| `lib/reader/reader.worker.ts` | The page readers |
| `worker-layout.ts`, `worker-detect.ts`, `worker-transcribe.ts`, `worker-transcribe-minicpm.ts` | The line models: regions, lines, and the text of each |
| `worker-page-finder.ts` | Which pages a scan shows, and which way up they stand |
| `worker-prepare.ts` | The next page's picture, cut up for the model |
| `worker-word-places.ts` | Where each word stands on the page |
| `worker-tagger.ts` | Which words name a person, a place or a date |
| `worker-picture-kinds.ts` | What a picture on a page shows: a seal, a map, a photograph |
| `worker-picture-meaning.ts` | Which pictures are like each other |
| `worker-meaning.ts` | What a passage or a question is about, for the search by meaning |
| `worker-tiff.ts` | TIFF files |

## When something breaks

- **An error has a name** (`trouble.ts`): the card's memory is full, the card computes wrongly, the download was cut off.
  `engine/failure.ts` puts servers' problems beside them, and `engine/FailureNote.svelte` says each in plain words.
- **An engine that breaks down is started again by itself**, and the page is read once more: a browser can lose the graphics
  card at any time, such as when the computer wakes up. After two pages in a row the reading stops, says why, and offers to
  try again.
- **A page's own fault does not stop the others.** A 500 from a server is about the one page. A 429, 502, 503 or 504 is about
  the server.
- **What is only away is waited for**: a server that does not answer or stays busy, a model whose download was cut off, and
  the archive when it gives no pictures. The engine's phase is `away` then. It is tried again after five seconds, then after
  twice as long each time, up to five minutes, and at once when the network is back (`engine/absence.svelte.ts`). A page that
  was being read again has its former text until then. What a person has to put right, such as a wrong key, stops the reading
  instead.
- **A server that says nothing may be well or gone.** A page can take minutes, but a tunnel also holds the connection to a
  server that is no longer there. So after a minute without a sign it is asked for its models. If it gives no answer for 14
  minutes, it counts as away (`silence.ts` in `@ra-atr/reading`).
- **An answer that ends without saying why** (`finish_reason`) comes from a server that never says it, or from one that is
  gone: WebKitGTK does not tell the two apart. The app asks for the models again. If the server answers, the page is marked
  incomplete; if not, the app waits and reads it again.
- **A lost card and full memory** are reported by ONNX Runtime only on the console, so the workers listen there
  (`watchGpu`).
- **What nobody caught** comes in at `log/faults.ts`, from the page and from every worker, and one notice tells of it. A page
  that cannot be drawn has `routes/+error.svelte` in its place.

### The log

What somebody may want to know later goes through `note()` in `log/note.ts`: that something was done and how long it took,
or that it went wrong. The workers note in the same way.

- **A note holds nothing of the person's.** It has a name out of a fixed list, a sentence that stands in the code, and facts
  that are numbers or words out of short lists. Only the message of an error can hold more. So what goes out of the log, to
  the clipboard or into a report, passes `leaving()` in `log/leaving.ts`, which takes out addresses, paths and all that
  stands in quotes. An error of the app's own names a file or a volume only at its end and in double quotes.
- **It is kept for three visits** in local storage, with 300 notes of each at most.
- **A visit that broke off is known by its lock.** A browser that runs out of memory ends a tab without a word. So the app
  writes down that a model is being started or reads, and holds a Web Lock for as long (`busyWith()`). A former visit that
  is still busy, and whose lock nobody holds, was cut off.
- **A report is the address of a new issue on GitHub** with the text in it (`log/report.ts`), so nothing is sent before the
  person sends it there.

### Telemetry

[Telemetry](../getting-started/telemetry.md) sends the same notes to whoever runs the app, where they have asked for it in
`telemetry.json`. What sends is loaded only then, and only if the person has not said no. `telemetry/signals.ts` decides what
goes out and under which name: a fact that is new in `Facts` does not compile until it has a name there, or `null` to stay
behind. The names stand in four places, the app, the collector, the dashboard and the document, and `make telemetry-check`
sends a visit through the real ones.

## Long readings

Nothing about a run is stored. Each page is kept as soon as it is read, and whoever asks for the volume again has the missing
ones read.

- **The time that is left** (`engine/time-left.ts`) is reckoned from the last 20 scans, without the first one, which has the
  start of the model in it.
- **The computer stays awake** (`shell/awake.svelte.ts`) with the browser's
  [screen wake lock](https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API). A browser gives that only to a window
  that can be seen, and not within huggingface.co.
- **Whoever is in another window is told** (`shell/bell.svelte.ts`), if they have asked for it: that a run is over, that it
  has given up, or that it has waited for five minutes.
- **A tab behind others is not put to sleep** while it holds a Web Lock. Chrome
  [freezes tabs](https://developer.chrome.com/blog/freezing-on-energy-saver) that have been hidden and silent for five
  minutes.
- **The model leaves the memory** ten minutes after the last page (`shell/rest.svelte.ts`): the page ends its worker, and the
  next reading starts it from the files on the computer.
- **Closing the window asks first**, but only while something would be lost (`shell/at-work.svelte.ts`).

## What the browser keeps

Nothing of it leaves the browser.

| Where | What |
|---|---|
| IndexedDB `ra-atr` | The open volumes, what was read on their pages, the pages' other texts, what their passages are about (for the search by meaning), the suggested tags that are not answered yet, the pictures from the computer and all small pictures (`library/shelf.ts`) |
| Cache Storage | The line models, and the networks that look at scans |
| Origin private file system | The page readers' weights |
| Local storage | The person's choices and what was measured here (`kept.ts`; the names begin with `ra-atr-`), the log, and for a moment the line that was just corrected |
| Session storage | The key of a connected server with its address, and what was searched for, filtered and sorted last, in the gallery and on the search page. It is there after the page is loaded again, also where the browser did so itself to a tab that was left for long, and goes with the window |

The desktop app on Linux keeps all models in a folder instead (`model-store.ts`, `src-tauri/src/models.rs`), as the web view
there allows them 1 GB together.

- **Pictures are written once.** Safari drops the file behind a picture whose record is written over.
- **What the browser does not take**, because the disk is full, is tried again every ten seconds, and the top of the window
  says so until it is there.
- **A browser may clear all of it** when the disk is full, and Safari does so after seven days of use without a visit. The app
  asks it to keep the data (`navigator.storage.persist()`).
- **A new version may need another store in the database.** The browser adds it only when no window with an older version has
  the database open, so the new window says that it waits for the other (`shell/OtherWindows.svelte`).

- **All of it can go at once** (`shell/clear-out.svelte.ts`). A running app has files open, and writes when its window is
  left. So the window stops keeping anything and is loaded again, and the new page removes everything before the app has
  started (`remove-all.ts`), which then does not start. The other windows hear of it, stop keeping, and show the same. They
  remove nothing themselves: a window that slept could do so hours later, over what is new. Only names of the app's own are
  removed, since a site can be shared with other apps. A new store has to have a name that `remove-all.ts` knows.

### A volume as a file

With no server, a file is how a volume gets to another computer. `library/volume-file.ts` describes it: a ZIP with the
opened pictures as they were, one JSON file for each scan with the record that IndexedDB has, and one for each other text.

- **What a file says is not trusted.** `library/saved-shape.ts` has a rule for every field and makes a new record of those
  that pass. A field that is added to the types has to get its rule there, or the app does not compile.
- **A volume keeps its id** on every computer, so opening one that is open already is noticed. One takes the place of the
  other, as the record does not say which of two texts of a line is the later one.
- **What a file lacks is known before anything gives way to it.** All of its texts are unpacked at once and held against the
  sums in the ZIP (`library/zip.ts`): a damaged one often unpacks without an error, with other letters in it.
- **`version`** in the file is raised when an older app could no longer read it.

## Files that people open

A PDF or a TIFF is one file with many scans in it. `paged-files/` has four functions for the rest of the app: what is in a
file, one page as a picture, a small copy of one, and the text that a page holds. A file that is a picture goes through the same, so nothing
else asks what kind it is. A file is known by its first bytes, not by its name.

- **The file stays as it is.** A page is drawn when it is looked at or read, so a PDF of 500 scans is open at once and takes
  no more room than the file.
- **PDF** is read and drawn by [pdf.js](https://github.com/mozilla/pdf.js), in workers. In WebKit the window has to draw the
  page itself (`WITHOUT_BITMAPS` in `pdf.ts`): a picture from pdf.js' worker arrives empty there, without an error.
- **The text in a PDF** is taken after the volume is open (`transcriptions/own-text.ts`), eight pages at a time: all of it,
  so that the search needs nothing of its own. A PDF of 500 pages was open in 0.4 seconds and had its texts after 11, with no
  pause of the window over 0.15 seconds. `mayHoldText` on a page says that it was not asked yet, so the next visit goes on
  where one ended. A PDF has only pieces of text with places: `import/pdf-text.ts` in `@ra-atr/document` makes lines and
  regions of them, and says when they are no text. It is marked with `made.inPdf`, as nobody has said that it is right.
- **Riksarkivet's text** works in the same way (`transcriptions/archive-text.svelte.ts`). A volume's manifest names an ALTO file
  for each page that has one, and only those pages get `mayHoldText`. The text comes when its page is opened, or for the whole
  volume when a person asks, four pages at a time. It is marked with `made.inArchive`. A page without a file (404) is not asked
  again; one that failed for another reason is.
- **TIFF** is read by code of our own, as the libraries that we tried lack kinds that archives have or show them wrongly.
  What it cannot read, it refuses with the reason.
- **Folders larger than the memory.** The desktop app gets paths, and `DiskFile` (`disk-file.ts`) reads as much of a file as
  is asked for. It has the methods of a `Blob` that the app uses, but it is none: where the browser itself takes a `Blob`,
  the compiler refuses it.
- **What a person looks at comes first** (`library.hurry`). The other small pictures wait for those in view.
- **A file that cannot be read any more does not hold up the others.** `shell/lost-files.ts` tells of all of them at once.

## Files that libraries fetch

ONNX Runtime and pdf.js fetch parts of themselves while they run. They get them from this site, `/ort/<version>/` and
`/pdf/<version>/`, where `frontend/app/scripts/copy-runtimes.mjs` copies them from `node_modules` before `dev` and `build`.
The version in the path keeps a cached `.wasm` from meeting a newer script. The condition `onnxruntime-web-use-extern-wasm`
in `vite.config.ts` keeps Vite from putting the runtime's files into the build a second time. The four fonts that pdf.js
brings for Arial and Helvetica are left out: they are under the GNU General Public License.

There are three builds of the runtime, and a visitor fetches one (`ort-build.ts`): the plain one for the line models, and one
of two with WebGPU. The smaller of these can wait for the graphics card without a detour, which only Chrome and Edge allow.
The desktop app on Linux and macOS leaves it out.

A web server in front of the site has to do four things, as the image's does (`.docker/nginx.conf`, which the chart repeats
in its `configmap.yaml`):

- serve `.mjs` as JavaScript, which nginx does not by default;
- send the [two headers](../getting-started/webgpu.md#if-you-run-the-site) that let a page use several threads;
- let browsers keep `/_app/immutable/`, `/ort/` and `/pdf/` for good, whose names change with their content, and have them
  ask for everything else at each visit;
- send the content security policy. It is written in `vite.config.ts`, SvelteKit puts it into the page with the hash of its
  own script, and `scripts/policy-header.ts` makes the header of it when the image is built. `bun run preview`, and so the
  browser tests, sends the same. The desktop app has its own in `tauri.conf.json`.

`scripts/licences.ts` writes `licences/bundled.txt` into each build: the licence texts of all packages that are part of it. A
package without a licence file stops the build until its terms are in `frontend/app/licences/`. For the desktop app it asks
`cargo` which Rust packages the program has on that system, and adds theirs.

**A private Space of Hugging Face** opens the app in a frame, with a signature in the address (`?__sign=…`), and refuses every
request without it. So the app's address keeps it (`private-space.ts`), and workers and the stylesheet get it into theirs.

## The interface

| Route | What it is |
|---|---|
| `/` | The start: what the app does, one field to open pictures or an archive volume, and below it the latest volumes |
| `/volumes` | Every volume as a card, the one that was open last first |
| `/viewer?volume=…` | A volume's pages side by side (`workspace/Gallery.svelte`) |
| `/viewer?volume=…&page=…` | One page (`workspace/PageView.svelte`): the picture, and the text beside it |
| `/search` | A search through all volumes, the pages that fit best first, and beside them the picture of the chosen one |
| `/catalogue` | The archive's catalogue, where the app runs with the search backend |

- `shell/` is the frame round every page, `start/`, `workspace/` and `catalogue/` hold the parts of the routes above.
- `ui/` holds components that know nothing of this app and could move to the design system.
- `keys.ts` is the one table of all keys. The handlers, the buttons and the list under ++question++ are made from it.
- `i18n.svelte.ts` holds every text in English and Swedish. A text that lacks one of them does not compile.
- `library/examples.ts` is the volume that a first visit finds. `static/examples/examples.json` says what each page is and
  what to try on it, and `tools/sample-reading/README.md` how to add one.
- `tour/` is "Show me how it works", on the first of these pages and then on the search page (`TourOn.svelte`). `round.svelte.ts` holds the steps on the
  page, each with what counts as done.
  All but the button is fetched when somebody presses it. The box finds its place beside the text by CSS alone (anchor
  positioning), and stands in the corner where a browser does not know that or the text leaves no room.

What it looks like and how it behaves follows Riksarkivet's workbench, so that a person who knows one knows the other. What
has been decided besides:

- **What moves says something.** At the first visit a line of an example is read before one's eyes and its names are
  marked, for that is what the app does, and the lion reads along (`start/start.css`). Then it stands still. Only the writing
  behind everything drifts on (`shell/DriftingInk.svelte`): in every frame with a graphics card, and in six steps a second
  without one. There it takes 8 to 12 % of a processor core, 20 % on the start page, and sixty steps took some 40 to 60 %.
  What somebody did is answered
  once, where they are looking: a line that was checked, or that Undo changed, lights up, and so do the words that a
  person came to a page for (`ui/answer.svelte.ts`). The icon of a button that copied turns into a tick for a moment. A
  button whose work takes a while says so itself (`ui/WaitButton.svelte`): a ring turns in it, it keeps its width and the
  keyboard, and a second press does nothing. Round the square of every Stop button a ring turns for as long as there is
  something to stop (`ui/StopIcon.svelte`). A panel slides open in 0.16 seconds (`ui/opens.ts`). A menu
  flows out of the button it belongs to, and back into it sooner (see below). A tick is drawn, a switch gives while it is pressed, and the
  blocks of a progress bar fill one after the other: those three are in the shared design system, for the other apps as well. Pages that are
  sorted, filtered or found again glide to their new places (`ui/glide.ts`): only those in view, and only by their
  `transform`. Where they were is measured as the new order is worked out, for an `$effect.pre` runs too late: with
  Svelte's `experimental.async` the lists are changed before it. With 1,000 pages, sorting them stops for some 0.08
  seconds more than without. The search waits until nobody has typed for 0.25 seconds, and keeps what it found 0.4 seconds
  longer where half a word fits nothing (`search/find.svelte.ts`). From one place to another the line in the
  top bar moves along, and a picture that was pressed grows into its page (`shell/going.ts`, by the browser's own view
  transitions). Without a graphics card the new place is there at once: the whole window fading came to 35 frames a
  second there, and now it is 60. From page to page nothing moves. It is CSS without a library, and is left out for whoever has asked their
  computer for less motion.
- **The app answers the pointer** (`ui/movements.ts`, and how it looks in `ui/glass.css`). In the bars, the menus and the lines of a
  page one light glides to what the pointer is on, where else a light goes out in one place and on in another. A bar of
  tools gets it by `data-glide`. A button gives way by five pixels while it is pressed, and springs back. What marks the choice
  in a row of options stretches on its way. One listener serves the whole app, nothing runs while nobody does anything, and
  only `translate`, `scale` and opacity are moved, besides the size of the light.
- **A menu flows out of its button** (`ui/flow.ts`). It begins with the button's place and shape, swells to its own, a little
  past it, and comes to rest; what stands in it comes last, and goes first. It takes 0.42 seconds, most of the way is gone after
  0.16, and going back takes 0.17. Nothing in it can be pressed for the first 0.16 seconds: it begins under the pointer, and
  letting go of the button would choose what has grown there. What opens without a button, as by a right click, grows
  where it stands. Without a graphics card the letters fade in and are not blurred: menus opened and closed at 57 to 60 frames
  a second then, also with the processor slowed down to a quarter.
- **A faint light lies behind everything**, warm as old paper at the left and the app's blue at the right (`--lamps` in
  `ui/glass.css`). It is weak on purpose: the scan is to be the strongest colour in the window. A `sheet`, for the bars and the
  panels, looks like frosted glass on it and is painted: the same light, fixed to the window, under a thin veil. So nothing
  is blurred, and a page is zoomed and dragged at 60 frames a second without a graphics card, where a real blur on every
  panel came to 40. No letter shines through, for letters that drift behind a text disturb whoever reads it, and the lines of a
  text stand on a plain surface.
- **Whatever has a word on it and can be pressed has one look:** the button variant `secondary`, which `ui/glass.css` gives a
  thin edge on the card's colour. Only the main action of a place is filled with blue, what is on is a blue box
  (`ui/chosen.ts`), and an icon alone is bare (`ghost`). Tools that share a box (`ToolGroup.svelte`) have its edge instead of
  their own. A light that followed the pointer behind the bars was tried on 1 January 2027 and left out: it shone blue beside
  the scan.
- **What opens for a moment is real glass.** What
  opens for a moment, as a menu or a notice, is frosted: the colours behind it come through, and no letter does. Its tint
  is 80 % in the light look and 77 % in the dark one, and its grey text is darker than elsewhere, so that it can be read over a black
  scan too. Its edge shines where the pointer is near. `glass` lets hardly anything through, and is for what lies over a page
  until it is answered. The Contrast theme, and whoever has
  asked for less transparency, get plain surfaces and no light behind them. Light that bends at the edge of the glass was tried
  and left out: where the buttons can be read, it cannot be seen.
- **The magnifying glass and the small picture follow the hand** (`viewer/Lens.svelte`, `workspace/SeenPart.svelte`). The glass
  draws the scan's own pixels, and has a cross in place of the pointer's arrow: the computer draws the arrow by itself, ahead of any
  page, and beside it the glass would always seem late. On the small picture one pixel is some thirty of the page, so the
  frame stays in the hand and the page glides after it, within about a tenth of a second.
- **The app has no sidebar, and one start page, at the lion.** The start page says in one line what the app does, and asks
  what to read. Who has no volume yet finds the example pages there. For the others the volume that they were in last comes
  first, with the way back to its page (`opened.ts`, `visits.ts`). All volumes are under **Volumes**, a place of its own, so
  that the bar never marks a place that the person did not go to. What is open stands in the middle of the bar, as the name
  of a window does, and not among the places.
- **No text is written over the page.** The picture stays readable: what was found is framed, the text stands beside it, and
  pointing at a line or a word in one lights it in the other.
- **Nothing that stays lies over a page.** The one exception is the dock with the buttons for zooming and turning the
  pages: it floats over the scan's lower edge, so that the scan has the whole height, and a page that is fitted ends above
  it. What can be done with the selected pages has a row under the gallery, and what belongs to a tool stands in the tool bar. The gallery
  measures its room with its row, so that no page changes its size when the row comes.
- **What the app says by itself moves nothing.** Notices lie over the pages in one corner (`shell/EngineNotice.svelte`), and a
  person can close them. The header still says the same in short.
- **A card in the gallery shows the page, not its text.** Pages are recognised by how they look, and the regions on them show
  whether the model saw what there is.
- **The page moves only when it has to** (`viewer/view.ts` in the viewer's package): when what was chosen is not in view or too
  small to read. It flies there on the path of [van Wijk and Nuij](https://doi.org/10.1109/INFVIS.2003.1249004), in 0.6
  seconds at most. For who has asked their system for less motion, all of it happens at once.
- **A line is a place, a filled box is switched on.** Where one can go is a link or a tab with a line under the one that one
  is in: *Volumes*, *Search*, the tabs of the model window. What is switched on is filled with blue (`CHOSEN`), as *Filter*.
  What belongs to a field stands by the field.
- **One colour stands for one thing.** Blue is what is chosen or was written by a person, amber what was found or differs.

A page can have five hundred lines and a volume thousands of scans. Of the text the first sixty rows are drawn at once and the
others in the frames after that. The gallery has a place for each scan from the start, all of one size
(`workspace/gallery-layout.ts`), and only those near the view have something in them (`ui/near.ts`).

### Search

One search (`@ra-atr/document/src/search.ts`) serves a page, the gallery and the catalogue. It goes through the text
itself and needs no index. A region is searched as running text, so that a word is found over the end of its line. Old
spellings are found by rules (`spelling.ts`), similar words by their letters (`alike.ts`). On 757 lines from 1654 to 1899, 94 %
of what the rules found on top was right, but only 7 % of the similar words. So these are shown only when a person asks for
them.

To replace what was found (`workspace/replacing.ts`), more has to be known than where it stands: whether it is a whole word,
and whether it goes over the end of a line (`PageText.words`). At most 2,000 places are listed at once, as nobody looks
through more. In a volume of 1,000 pages with 40,000 lines, 2,000 places were found in 0.14 seconds and
replaced in 0.18. With the page that shows them it takes about 2 seconds, and so does taking them back: a page is given its
lines all at once (`edits.replace`), for one after the other took 11.

It is done on the search page (`search/ReplacePlaces.svelte`). Each place shows the word in the handwriting
(`search/crops.ts`): the scan is opened once for all places on a page, only when the person scrolls near that page, and one
page after the other. What is kept is a small JPEG for each word.

The search through all volumes (`ranking.ts`, `search/find.svelte.ts`) ranks pages by BM25. It counts parts of words, four
letters long, after the spelling rules, so that a misread letter costs a word only some of its parts. A page is ranked by its
best passage of about 60 words, for a long page would else win by its length.

It has no index and no library. On a text of about a million words, going through the text took 0.1 seconds a question and
73 MB of memory. An index made with MiniSearch answered in 0.02 seconds, but took 335 MB and 2.9 seconds to make. The pages are
made ready at the first search, in pieces of 12 milliseconds, and again only when they change.

What it finds was measured on 1,421 passages of old Swedish, with 42 questions in today's words and 14 names. The right passage
was among the first ten for 23 questions and all 14 names. With 6 % of the letters misread, it was so for 20 and 14. BM25 on
whole words found 16 and 13, and with misread letters 15 and 9.

**By meaning.** With *Meaning* chosen instead of *Words*, `worker-meaning.ts` makes a row of numbers of each passage and of the
question. Texts of like meaning have rows that point the same way (`likeness` in `@ra-atr/reading`). A page counts by its best
passage, and only the 30 most alike count, none far behind the first. The two lists become one by the places in them (`merged`
in `search/by-meaning.ts`): 1 / (60 + place), added up.

There are two models (`packages/reading/src/meaning.ts`), and `search/meaning-model.ts` says which one a computer gets:

- **Saga** (`sv-embed-saga-v2`, made for Swedish by NAISS, in 4 bits) on a graphics card that is not a part of the processor
  and has 1.5 GB free. Of its 1,024 numbers the first 512 are kept, which find as well.
- **multilingual-e5-small**, in 8 bits, on the processor for all others, and for the rest of the visit where the card fails.

Rows of the two say nothing of each other. A row's length tells whose it is, and those of the other model are kept: on another
day the card may have room, or none. For the 42 questions in today's words, on the same texts in passages of about 70 words:

| Searched | Right one first | Among the first 3 | Among the first 10 |
| --- | --- | --- | --- |
| Words | 12 | 15 | 29 |
| Small model | 10 | 20 | 28 |
| Small model and words | 14 | 23 | 32 |
| Saga | 18 | 26 | 29 |
| Saga and words | 18 | 26 | 34 |

This comparison has a script of its own, also for the words, so its figures for them are not those above. The limits of Saga
were chosen on the same questions, which makes its last row look a little better than it is. On a strong card Saga took 0.055
seconds a passage, and 0.011 with sixteen at once; on the processor with four threads one second or more. The small model takes
0.04 there, and 0.12 with one thread. Passages of fewer than four words are left out for Saga: "Christina 15." was more like
every question than the right answers were, also like a word without meaning.

Rows are kept with a byte a number, which finds as well as the numbers in full, in IndexedDB beside the text of their passage: after a
correction only the passages that changed are made anew. With a million words on 4,008 pages that are all ready, a question took
0.3 seconds, and 0.2 by words alone; the window never stood still for 50 milliseconds (30 December 2026, a workstation). With the
small model, to make as many pages ready takes about 12 minutes there, reckoned from the first 160. It holds about 0.8 GB
while it works, and leaves the memory after a minute of rest.

### Tables

A row is a line with tabs between its cells, and `cellOfWords` in `@ra-atr/document` says for all of the app which cell a word
stands in. No model gives the places of cells: on the page a cell is the box round its words.

- **A table that went wrong is told by its rows' numbers of cells** (`fitOf` in `workspace/pieces.ts`). The number that most
  rows have is the usual one. If more than one row in four has another, the table is in doubt.
- **Each change of its rows and columns** (`workspace/table-changes.ts`) is a function from the rows to new ones, and one step
  for Undo. The words go along with their cell. What the model had read stays with the rows (`read`), so that the model is
  measured as before. Several cells that are pasted or emptied at once go the same way (`withWritten`).
- **Several chosen cells** are the `area` of the page's text (`text-view.svelte.ts`), kept by the ids of their rows. The
  page knows of one chosen cell only, which is always one of them.
- **Copied cells** leave as tabbed text and as an HTML table (`workspace/copied-cells.ts`). A table is taken first when they
  are pasted: in text, nobody can tell a quoted cell from ditto marks.

### Two texts of a page

`compareTexts` in `@ra-atr/document` goes through the words of both in reading order, whatever line they stand in, because two
models rarely break a page into the same lines. How a word is divided at the end of a line does not count. A line that is
taken from the other text is a corrected line that also has the name of that text (`takenFrom`).

**The readings of a volume** are measured by `accuracy/`: `texts.ts` says which texts each page has and which can serve as the
ground truth, `measure.ts` compares them. A text that a person has corrected still holds what the model had read (`asRead`),
and that is what is measured.

### For everyone to use

- Whatever a pointer does, the keyboard does: the text is one stop of the Tab key, and moved through with the arrows.
- **One tooltip serves the whole app** (`ui/tips/`). It shows what a screen reader is told: a control's name, its description
  and its key (`aria-label`, `aria-description`, `aria-keyshortcuts`). What is missing from the tooltip is missing for a screen
  reader too.
- `bringIntoView` (`ui/into-view.ts`) scrolls to things. The browser's own `scrollIntoView` moves the place that the Tab key
  goes on from.
- `app.css` has rules for high contrast (`forced-colors`), where the browser paints over the marks for what is chosen.

### The page viewer

`@ra-atr/page-viewer` draws the page's picture and its marks on one WebGPU canvas. Its renderer is Riksarkivet's workbench's;
`PROVENANCE.md` there says which files. The app mounts `PageStage`, gives it the page, and shares a `PageFocus` between it and
the text: what is pointed at and what is chosen. `ScanStage` is the same picture with the cut and the frame that a person
pulls. It draws when something changes, and otherwise rests.

- **The start page does not wait for it.** What the rest of the app needs of the viewer comes from
  `@ra-atr/page-viewer/light`. `start-is-light.test.ts` follows the imports of the start page, and fails if something heavy
  comes among them.
- **Without WebGPU** the same component draws the same page on a 2D canvas (`viewer/flat-picture.ts`), also when the browser
  loses the card and gets no other. WebKit on Linux skips pixels where a canvas draws a picture much smaller than it is, so
  `media/image/halves.ts` halves it first.

### Exports

`@ra-atr/document` writes a page in thirteen formats (`exportPages`), as one file a page or one for the volume. A format is a file
in `src/formats/` and a row in the table in `export.ts`; the dialog and its preview take it from there. The tests check ALTO,
PAGE and TEI against the formats' own schemas.

- **Word and Excel files** are a few XML files in a ZIP (`formats/office.ts`), written without a library, which keeps the app
  small. Word [takes at most 63 cells in a row](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oi29500/232ad787-a044-4a52-851d-b4544c285aab)
  of a table and refuses the file otherwise, so a wider table is written as lines. Every cell has to have a paragraph, also an
  empty one: Microsoft's own checker does not notice where one is missing, so `office.test.ts` looks for it.
- **Tables have a CSV of their own** (`formats/tables.ts`), as the other one has a row for each line of the text.
- **The unseen text of a PDF** is what a search in it finds and marks (`hidden-text.ts`). Each word is put where it stands, as
  far as [that is known](readers.md#where-a-word-stands). No other format has the places of words: they are estimates, and a
  file would state them as facts. `export.test.ts` checks that.
- **The lines of a page reader** have a place in PAGE XML, ALTO and hOCR, as Transkribus and eScriptorium work line by
  line. It is the box round the words that were found on the ink, so it is an estimate, and is marked as one:
  `comments="estimated place"` on PAGE's `TextLine`, a tag with the label `estimated place` in ALTO, and
  `data-place="estimated"` in hOCR. An import sees the mark in PAGE and ALTO, and works the places out again, unless the
  line has been given a baseline in PAGE since. The app writes none, as nothing has measured one. The words are looked
  for when the file is made, page by page (`Format.placesLines`).
- **PAGE XML** wants an outline for every region and every line. A region without a box gets the page's own, with
  `conf="0"` and a comment. A line whose words were not found on the page gets that of its region in the same way. The
  other formats give such a line no place.

### Imports

`readPictureList` in `@ra-atr/document` makes titles, dates and reference codes of a CSV or JSON file. It knows the columns by
the words in the head, and says that a file is no such list where the head names no file, or nothing of it: so the tables that
the app itself exports are none. `start/picture-lists.ts` finds the picture for each row before anything is opened. What is
said of a picture is `about` on its pages, which goes along with them into the shelf, a saved volume and the exports.

`readTranscription` in `@ra-atr/document` makes regions and lines of a file's bytes: PAGE XML of every version, ALTO from
version 2 on, and plain text. `transcriptions/` finds the scan for each file (`match.ts`) and puts the text on it (`take.ts`):
by the file's own name first, then by the picture that it names. An imported text is a text of the page like one that was
read, with the file's name where the model's would stand (`made.file`).

## The desktop app

The desktop app is the same static site in a window of its own, made with [Tauri](https://v2.tauri.app). Reading, pages and
text are all in the web view. The Rust code in `frontend/app/src-tauri/src/` does what a page cannot:

| File | What it does |
|---|---|
| `window.rs` | Opens the one window as it was left, and brings it to the front |
| `closing.rs` | Asks before the window closes while something would be lost, and closes it when the page no longer answers |
| `memory.rs` | Says how much memory the computer has |
| `saving.rs` | Writes a file that is saved beside the former one, which it replaces once all of it is there. What is not whole is removed, also when the app closes. Shows a saved file in its folder: the page names it by a number, never by a path |
| `models.rs` | Keeps the models in a folder, on Linux |

`computer.ts` is the seam: opening and saving files go through it, in the browser and in the desktop app alike. What the
page may ask of the system is listed in `src-tauri/capabilities/`. The window's security policy and its headers are in
`tauri.conf.json`.

`shell/newer.svelte.ts` asks GitHub's API for the latest release, once a day at most. Of the answer it takes three numbers and
nothing else, and it makes the address of the release's page of them. The app has no updater, because its installers are not
signed.
