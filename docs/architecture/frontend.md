# Frontend Architecture

## Overview

The frontend is a SvelteKit 3 single-page app (Svelte 5). It builds to static files with one `index.html`, which answers
every address, so it runs from any web server and needs no backend. The same files are the inside of the
[desktop app](../getting-started/desktop.md). Pages are read by a model in the browser, or by a server with a graphics
card that the person connects.

`frontend/` is a bun workspace: the app, and the packages it is built on. A package is used as source; there is nothing
to build between a change in one and the app.

```
frontend/
├── app/                     # ra-atr, the app
└── packages/
    ├── document/            # @ra-atr/document: a page with what was read on it, and the files it is written to and read from
    ├── mcp/                 # @ra-atr/mcp: reads scans for an assistant, and shows them in its chat (see MCP Server)
    ├── reading/             # @ra-atr/reading: asking a server, understanding its answer, which pages a scan shows
    └── page-viewer/         # @ra-atr/page-viewer: a page and what was read on it, drawn with WebGPU
```

| Technology | Purpose |
|-----------|---------|
| SvelteKit 3, Svelte 5 | App and UI framework; its options are in `app/vite.config.ts` |
| [`@ui-kit/core`](https://github.com/AI-Riksarkivet/ui) | Riksarkivet's design system: components, tokens, themes |
| Tailwind CSS 4 | Styling, on the design system's tokens |
| TypeGPU | The page viewer's WebGPU code |
| ONNX Runtime Web | The models in the browser: WebAssembly for the line models, WebGPU for the page readers and MiniCPM-OCR |
| Tauri 2 | The desktop app's window |
| Bun | Package manager and script runner |

## How a page is read

Everything the app does goes through three modules that hold its state, in `frontend/app/src/lib`:

``` mermaid
flowchart LR
  reading["reading<br>the queue"]
  library["library<br>volumes and pages"]
  engine["engine<br>a model or a server"]
  reading -->|1. the page's picture| engine
  engine -->|2. its text, while it comes| reading
  reading -->|3. written on the page| library
```

- **`library/library.svelte.ts`** holds the open volumes. A page is one reactive object (`ImageDocument`) for as long as
  its volume is open; whoever changes it says so with `library.changed(page)`, which keeps it in IndexedDB, at most once
  a second, and at once when a page has been read. Pictures from the computer are kept too; an archive volume's pictures
  are fetched again, and the last ten are held in memory. What is known of a page in this visit only, such as its undo
  steps, hangs on that object (`library/of-pages.svelte.ts`): a volume that is opened again has new ones. All windows of
  the app share what is kept (`library/other-windows.ts`): each tells the others what it has written or removed, and they
  take it from there, so that none writes over another's corrections with its own older text. Only a page that a window
  is just reading stays as it is there.
- **`library/edits.svelte.ts`** makes a person's changes, and takes them back: a corrected line, a region that is moved or
  removed, a scan that is cut. They are kept at once, not with the next second's writes. WebKit gives up a write to
  IndexedDB when its window closes, so a corrected line is also noted in local storage until the database has it, and the
  next visit takes up a note that is still there. While a page is read again, its former text is held beside the new one
  (`library.formerOf`): a correction stays with the text that it was made in, and if the reading comes to nothing, the
  former text stands there again with what was corrected meanwhile.
- **`library/versions.ts`** knows the other texts of a page. The page's record lists them, with the model, the date and
  the number of lines of each (`TextVersion`). The texts themselves have a store of their own and are fetched when one is
  compared or used. A version belongs to the part of the scan that it was read on. If the scan is cut or turned
  afterwards, `textOn` puts its lines where they stand on the page as it is now.
- **`engine/reading.svelte.ts`** takes what the person asks for (a page, a volume, a drawn region) and gives it to the
  engine, as many at once as that reads at once. A wish follows its page when the scan is cut meanwhile, and falls when the
  volume is closed. A page on which more lines were corrected since it was asked for keeps its text and says so
  (`correctedOn`). What was left when a server or a model failed is still known, and "Try again" goes on with it.
  `engine/page-status.ts` says from the page alone whether it is unread, read, read in part or failed, so that the
  gallery, the page strip and the library say the same. `engine/outcome.svelte.ts` keeps that answer until the page
  changes, as a gallery asks it of all its pages after each one that was read.
- **`engine/engine.svelte.ts`** is the one that reads. It is loaded when it is first needed (`ready`), and choosing
  another frees what the one before held.
- **`engine/fit.ts`** says before a download how well a model goes with this computer. A browser tells little: whether it
  can use a graphics card, whose that is, and the computer's memory in coarse steps; nothing of the card's memory or its
  speed. So every model says what it needs, as measured
  ([the numbers](../getting-started/configuration.md#what-a-model-needs)), and "Read with" sorts them by that. How long a
  page takes is said from the pages that were read here (`engine/pace.ts`), and before there are any from the
  measurement. Whether the card has room can only be tried: the app asks for the least memory that the model gets by with,
  and gives it back (`hasRoomFor` in `webgpu.ts`).

An engine gives one of two things, and the rest of the app is told which (`engine.gives`):

| | `lines` | `blocks` |
|---|---|---|
| Read by | the line pipeline: regions, then lines, then the text of each line | a page reader: the whole page at once |
| In the browser | Swedish Lion, Tridis, MiniCPM-OCR | Swemotron-HTR and Nemotron |
| On a server | one that speaks the workbench's model protocol (`model-protocol.ts`), or this project's own GPU server (`gpu-client.ts`) | one with OpenAI's API and a model that reads pictures, behind vLLM, llama.cpp or Ollama (`endpoint.ts`) |
| Places | a box for every line, and the ink under every word | a box and a class for every block, and for every word where the model looked, drawn in to the ink there. From a server the same, if it has the plug-in for word positions; else blocks only, and from some [other models](#other-models) not even a box |

A page reader in the browser and one on a server give the same: the blocks of a page, as far as the model has written them.
For a server that is the interface `BlockReader`; what the model in the browser writes goes through the same `splitBlocks`.

What asks a server is in the package `@ra-atr/reading`, which knows nothing of a window: a program without one can read
pages with it too. What it needs of pictures, their size and smaller copies, is handed to it (`Pictures`). What the
kinds of servers have in common (the address, the key, waiting for a busy one, what can go wrong) is in its `asking.ts`.

A server says where its model looked for each word if it has the plug-in that the page reader's authors publish ([how to
start one](../getting-started/server.md#show-where-each-word-is)). vLLM passes this on with whole answers only, so
there the text comes at once instead of piece by piece. The app finds out before the first page, with a question for one
token on an empty picture (`endpoint.ts`), and reads the places in `served-looks.ts`.

**The next page is ready when this one is done.** While a page is read, the scan of the next one is looked at, its picture
fetched, and cut up for the model in a worker of its own (`reader/ahead.ts`). Without that, the graphics card had nothing
to do for 0.8 to 1.2 seconds between two pages of an archive volume; now it is 0.05. At most two pages are held ready, as
each takes about 30 MB.

**A server with a page reader gets four pages at once** (`engine.atOnce`). Most of what a page takes there is waiting, for
the picture from the archive and for the server. An archive volume took 0.31 to 0.42 seconds a page that way, against 0.83
one after another, and no less with six or eight at once (one RTX PRO 6000 that other programs used too). The two pages of
an opening go at the same time as well when only that scan is read. Each time that a server answers that it is busy it gets
one page fewer at a time, down to one.

**Text is not lost to a reading.** What stands on a page stays until the new reading of it is there, and a reading that
fails leaves it as it was. When a whole page has been read again, its former text is kept as a version, unless the same
model has said the same again. A region or a line that is read again leaves no version, so the app asks first if a
person has corrected lines there (`workspace/read.ts`, which every button that reads goes through). It also asks before
several such pages are read again. Every reading is one step of the page's undo, as every correction, removed block and
cut is.

## The line pipeline

```
Page → regions (RTMDet) → lines (YOLO) → text of each line (TrOCR or MiniCPM-OCR)
```

`worker-state.svelte.ts` (`HTRWorkerState`) runs it, in workers or on the GPU server:

- `worker-layout.ts` finds the regions, `worker-detect.ts` the lines in each.
- `worker-transcribe.ts` reads a line with TrOCR on the processor, `worker-transcribe-minicpm.ts` with MiniCPM-OCR on the
  graphics card. There is one such worker: each would hold a copy of the text model.

**The runtime gets a model's graph, and takes the weights from the file one by one** (`weights-apart.ts`). Handed the
whole file, it holds it up to three times while it starts, and WebAssembly has 4 GB at most: Tridis, whose two files are
2.3 GB, failed at every second start. The app therefore writes the graph anew, with the place in the file for each
weight. The text is the same, and the browser's tab takes 4.5 GB instead of 8.1 while Tridis reads.

The models are the profiles in `model-config.ts`. Their files are kept in parts of 32 MB, so that a download that breaks
off goes on where it stopped (`model-cache.ts`), and a part that was damaged on the disk is fetched again.
`model-store.ts` is the seam for where: the browser's Cache Storage, or a folder of the desktop app's on Linux, where the
web view keeps 1 GB at most and one file can have 1.3 (`src-tauri/src/models.rs`). A store is asked by name only. To list
one, WebKit reads every byte in it: that kept the window waiting for half a minute at each start.

Two things here look as if they could be simpler, and were measured:

- **Pictures are scaled as Pillow does it** (`preprocessing.ts`), because the models were trained on pictures scaled so. A
  canvas scales more coarsely: on 757 test lines 13.3 % of the characters were wrong with it, against 11.4 %.
- **A line that runs away is cut** (`loops.ts` in `@ra-atr/reading`): a row of dots to a sum makes MiniCPM-OCR write the
  same on and on, up to the most it may. Only a text that did not end by itself is cut, to one copy of what it repeats.

## The page readers

One model takes the whole picture and writes the text in reading order as blocks: each block has a rectangle, a class
(Text, Title, Table, ...) and its text.

```
Page → page reader (vision encoder → decoder with drafter) → blocks (rectangle, class, text)
```

There are two: **Swemotron-HTR** for handwriting and **Nemotron** for print. They are the same network with other weights:
the first was trained from the second.

### Models and licences

Their weights are not copied anywhere: the page downloads them from the models' own repositories at pinned revisions,
which `lib/reader-config.ts` names (`PAGE_MODELS`).

| Reader | Model | Licence |
|-------|-----------------|---------|
| Swemotron-HTR | [Gabriel/diffu-nemotron-parse-htr](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr), revision `894043daec2b2d27270f0777138d9c083208149f`: the ONNX packs made by the model's author | [OpenMDW-1.1](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/blob/894043daec2b2d27270f0777138d9c083208149f/LICENSE); its tokenizer is under MIT, as that file says |
| Nemotron | [nvidia/Nemotron-3.5-Parse](https://huggingface.co/nvidia/Nemotron-3.5-Parse), revision `c06ae3d0360b0c7ad02dd2c8ca678eb8d379f423`, of which the page takes the drafter; the rest from its conversion [XDcobra/Nemotron-3.5-Parse-ONNX](https://huggingface.co/XDcobra/Nemotron-3.5-Parse-ONNX), revision `eea0b570d3536f8097c244fd25f7fadbd34ed0c5` | OpenMDW-1.1, both |

To move a reader to another revision, name it in `lib/reader-config.ts` and in the three tools that make this site's
graphs of the published ones (`tools/reader-decoder/add_outputs.py`, `tools/reader-encoder/cut.py`,
`tools/original-reader/graphs.py`), run the tools with `--check`, and commit what they write. A graph is found by the hash
of the published one. Where that has changed and the tools were not run, the page takes the published graph without a
word: it then cannot say where on the page a word stands, and a slow graphics card stops for a whole page's picture.

The conversion of Nemotron has no graphs that are fast in a browser and no drafter. `tools/original-reader/graphs.py`
takes the graphs of Swemotron-HTR and points each weight in them at the original's; the results, without weights, are in
`frontend/app/static/nemotron-parse/`.

The licence of the reader's code, ported from the model author's demo, is a separate matter: see
`lib/reader/PROVENANCE.md`.

### Which reads what

Measured on 22 December 2026, in the browser but for the two marked with a star, which were read on vLLM:

| | Swemotron-HTR | Nemotron |
|---|---|---|
| 48 printed pages of [olmOCR-bench](https://huggingface.co/datasets/allenai/olmOCR-bench) (old scans, columns, small print, tables), 231 checks | 13 % right * | 78 % right |
| 31 pages of Swedish handwriting whose text is known | 12 % of the characters wrong | 67 % wrong * |

Swemotron-HTR may have seen some of those 31 pages while it was trained.

### Modules

- `lib/reader/`: the model in the browser: the worker, decoding, downloads and the self-check. Much of it is ported from
  the model's upstream demo; `PROVENANCE.md` there says what was taken, from where, and what is changed. What is
  unchanged is kept as upstream wrote it, so that a later upstream change can be diffed in.
- `lib/reader-config.ts`: the models, their pinned revisions, and what each is decoded with.
- `lib/reader-state.svelte.ts`: `PageReaderState`: load, make a page ready, read pages and regions until the caller's
  signal says stop. It stands beside `HTRWorkerState`.
- `@ra-atr/reading`: what is the same for a model in the browser and one on a server. `answer.ts` takes an answer apart
  into blocks. `text.ts` gives a block's text line by line, without what the model writes to mark it: tables in LaTeX,
  HTML, OTSL or Markdown become rows and cells (`tables.ts`), and signs for bold, headings or raised digits are taken out
  (`marks.ts`). In a wide ledger the model often ends a table after its headings and goes on with the rows. They are
  read as rows of the same table, whether it has ended or not.
- `lib/reader-document.ts`: blocks into a page: a block becomes a group, each line of its text a line. A block that has
  ended is not written again, so what takes an answer apart must not change its mind about one.

### Packs and the self-check

Swemotron-HTR is published as several *packs* (the same weights in different number formats and graph
layouts). On load the worker runs a **self-check**: small probe graphs (`frontend/app/static/selfcheck/`) are computed on
the visitor's GPU and compared with known answers, because some WebGPU drivers compute this model's attention wrongly. A
ladder then takes the fastest pack whose probe passed; without a usable GPU it takes the CPU pack, and the app asks before
it does. A pack whose probe failed is never read with. Nemotron has one pack, and needs a graphics card that passes for it.

On the CPU the reader runs in WebAssembly, whose memory ends at 4 GB, and a full-size page does not fit the
vision encoder there. `frontend/app/src/lib/reader-size.ts` scales such a page down to a number of patches that
was measured to fit (the page then says at which size it was read); small handwriting reads worse at that size.

The files (about 1.4 GB for each reader) are downloaded in parallel ranges and kept in the browser's origin private file
system (folders `htr-packs` and `nemotron-parse`), not in Cache Storage. The desktop app on Linux keeps them where it
keeps the line models', in parts as those (`reader/pack-files.ts`). A download cut off by the network is tried again;
the files that arrived whole are not fetched twice. A reader that is here in full, its tokenizer with it, also starts
when Hugging Face does not answer: its addresses are pinned to a revision, so what is kept of them cannot be out of
date. Files of another revision do not count as here. The name of a kept file holds a hash of its address, by which they
are told apart. The app asks before it downloads the new revision, and removes the other when that starts.

The large files are never in memory as a whole, unless the disk has no room for them. What arrives is written to its place
on the disk at once (`download.ts`, and `downloadToFolder` in `model-cache.ts` for the desktop app on Linux). The runtime is
handed something that looks like the file and reads a part of it when that is asked for (`weights.ts`). On Linux the
desktop app could not do without: on a computer with 16 GB, WebKit ends a page that takes 8 GB. With the files whole in
memory it came to more than that after a download, and without them it takes about 6 GB.

The decoder and the drafter compute in single precision, but most of their weights are stored in half. The published
graphs widen them with nodes of their own, and the runtime then holds both. The graphs in `frontend/app/static/` ask for
the same weights in single precision instead, as a second file. There is no such file: the page makes each part of it
when it is asked for.

### The page in steps

Before the first word is written, the picture goes through the vision encoder: 27 blocks of one form, over some 10,000
tokens for a full page. As published it is one graph, and all of its work is given to the graphics card at once. A slow
card is then busy for a minute, with single steps of more than a second, and hardly draws anything else meanwhile. So
`tools/reader-encoder/cut.py` cuts the graph into four small ones (`frontend/app/static/encoders/`). Two of them serve all
27 blocks, with a block's weights as their inputs, and `encoder.ts` decides how they are used:

- **The card is tried once**, with a small blank page, and on a fast card with a larger one. From that the page knows about
  how long a picture will take (`speed.ts`). It also compares a page that was computed in pieces with the same one computed
  whole. If they differ, nothing is cut into pieces on this card. The browser keeps the outcome.
- **On a slow card each block is computed in pieces**, in so many that the card has work for about 60 milliseconds at a
  time. The page waits until that is done before it sends more, and in between the card can draw. If the pieces take much
  longer or shorter than thought, the next block is cut anew. The result is the same to the last bit.
- **On a fast card a block is one piece**, and the next is sent while the card computes it, so that it never waits.
- **The weights of all blocks stay on the card** if it has room for them and if reading them from the disk for every page
  would take more than 15 % of the time that the page takes. Otherwise only one block's are there at a time, and the next
  one's are read meanwhile.
- **The published graph is still there.** It is used if the steps cannot be fetched, belong to another revision of the
  model or fail on this card.

The decoder's first step is by far its largest: it takes in what the encoder has made of the page, some 2,600 rows, and then
the prompt. By arithmetic that is about 3 % of the encoder's work, so a card that looks at a page for a minute would be busy
with it for two seconds. Such a card is given some of the rows at a time, never fewer than 64, and each piece is waited for
(`takeIn` in `runner.ts`). A fast card gets them all at once, as every piece costs about ten milliseconds more. The text is
the same: ten pages gave the same tokens both ways.

Firefox tells only every tenth of a second that the card is done, unless it is given something to do. So while it waits, the
page sends it empty work (`waiting.ts`).

| Swemotron-HTR on an RTX PRO 6000 | One graph | In steps | As on a slow card |
|---|---|---|---|
| A letter of 231 tokens | 3.4 s | 3.6 s | 16 s |
| A police report of 861 tokens | 7.6 s | 7.9 s | 21 s |
| Memory of the browser and the card together, at most | 9.5 GB | 6.5 GB | 4.7 GB |

The text was the same each time. In the last column the card was as fast, but every block was computed in 38 pieces and its
weights came from the disk. The memory in the first column is from before the files were read in parts.

For how long the screen stood still at most is noted in the log with every page and every start of a model, if it was half a
second or more (`engine/standstill.ts`). So a report from a slow computer tells whether the pieces were small enough.

### Decoding

- **Always the likeliest token**, under the rules that each model's authors publish with it: Swemotron-HTR may not write
  ten tokens in the same order twice, Nemotron pays a penalty for repeating itself. Both have to close a block in which the
  same few tokens come more than ten times in a row (`repetition-stop.ts`).
- **In the rows of a table the first rule holds for twenty tokens**, for Swemotron-HTR. A column of numbers
  repeats itself, and a model that may not write what stands there writes something else. That rule is ra-atr's own. On 233
  handwritten pages with 244 tables it brought the score for cells beside their right neighbour (F1) from 57 to 60 %, and
  left the words as they were. Where the model loses count of a table's columns it stays at ten, as such a table would
  come out worse (`Chooser` in `draft.ts`).
- **A row of a table ends at 100 cells** (`MOST_CELLS` in `@ra-atr/reading`). The first rule forbids a long row of empty
  cells. So in a wide and sparse table the model puts stray signs into some of them, loses count, and would go on until
  its limit. `Chooser` closes the table there, and the model goes on with the page. At the second such row the reading
  ends, or at the first if it was asked for one table only. The answer of a server is broken off at the first
  (`hasRunAwayOnPage` in `loops.ts`). Swemotron-HTR gets lost in a certain ledger from the 18th century: it stopped
  after 10 seconds that way, and after 64 without (on an RTX PRO 6000).
- **A drafter**, a small second model, proposes 16 tokens at a time, and the reader checks them in one step. The text is
  the same as without it, and is written 1.4 to 4.3 times as fast (four pages with each reader; more than 16 were no
  faster). Where a card computes the reader right but not the drafter, the page is read without.
- **The tokens are chosen on the graphics card.** A step scores 72,512 tokens in each of 17 rows. Those are five megabytes,
  which had to be fetched from the card to pick 17 tokens. The decoder's graphs in `frontend/app/static/decoders/` also
  give the 16 highest scores of each row, and these settle nearly every choice (`highest.ts`). Where they do not, all
  scores are fetched as before; so they are for the whole reading if a card gets the highest wrong, which is looked at
  while the model warms up (`runner.ts`). `tools/reader-decoder/add_outputs.py` writes these graphs: after a new model
  revision, run it again with `--check`.
- **Chrome and Edge wait for the graphics card without a detour** (`lib/ort-build.ts`). ONNX Runtime has two builds for
  WebGPU. One can stop and go on in any browser, for which its code carries a second way through every function. The other
  leaves that to the browser (JavaScript Promise Integration), and is two thirds of the size.
- **What was written twice is left out** (`cleaning.ts`): a block that repeats an earlier one, and lines copied from one
  that it overlaps. These are the authors' filters as well. ra-atr also takes out the marks of a block that the model
  begins once more within a block. A table that it begins again within the table is not recognised, and stands there twice.

The choice on the card and the smaller build together halve the time that the writing takes, and leave the text as it was:

| One page of 706 tokens, Swemotron-HTR on an RTX PRO 6000 | Before | With both |
|---|---|---|
| A step: 17 tokens proposed, checked and chosen | 46 to 50 ms | 24 to 25 ms |
| Writing | 2.8 to 3.0 s | 1.5 to 1.6 s |
| The whole page | 4.3 to 4.4 s | 2.9 to 3.0 s |

On 26 pages, 12 with Swemotron-HTR and 14 with Nemotron, up to 4,000 tokens long, every word was the same, and no
certainty differed by more than 0.00003.

### How the text appears

A step brings up to 17 tokens, and a server sends what it has a few times a second. Shown as they come, the pieces make the
text jump. So it flows, for the models here and on a server alike:

- **Letters come with every picture of the screen** (`flow.ts`), as fast as the pieces come on the average and about two
  pieces behind the last one, but never more than a second. When the page is done, all of it stands there.
- **The list glides along** with the line that is written (`ui/along.ts`). It stays where the person moves it, and goes on
  when they are back at that line.
- **The page is lit up where the model looks**, from step to step, as a band that follows the lines (`TRAIL` in the
  viewer's `page-marks.ts`).
- Whoever asked their computer for less motion gets the pieces as they come, and a list that does not glide.

### A region read as a table

Swemotron-HTR is trained on running text, and writes 4 of 10 handwritten tables as plain lines. Its authors
read tables with a model of their own, which is not published. What the app has instead is a word from the person: a
region can be **read as a table**. The model is then given the beginning of its answer, a corner and `\begin{tabular`, and
writes the rest itself.

The method is the authors' (`logitsprocs/table_insert.py` in the model's repository). In the browser `Chooser` puts in
those tokens (`asTable`); a server gets them as the beginning of the answer (`endpoint.ts`), which plain vLLM goes on
from without a plug-in.

On the same 233 pages, for the tables that the page's reading had written as lines, the score for cells beside their right
neighbour went from 0 to 60 %. Where that reading had found the table, reading it alone brought nothing. So it is offered
for regions that are no table yet. It is not done for whole pages: the model would begin with a table there too, whatever
is on them.

Tables of eight and more columns stay poor in either way, at about 30 %.

### Other models

A server may have [a model of other makers](../getting-started/other-models.md). Two things differ from one to the next.

**How it is asked** goes by its name (`manners.ts`): its makers' own words where the app knows them, else a general prompt.
Many of these models write nonsense if they are asked in words that they were not trained with. The person sees the prompt
under "Read with" and can write another (`engine/PromptField.svelte`), which `engine/remembered.ts` keeps for that model.
What a person has chosen is one value from there to the text that comes of it (`OwnPrompt`): the reader says what it
asked, the reading keeps it, and so two texts of the same model can be told apart (`promptInWords` in `text-names.ts`). A
table that is read as one is asked for in words made for tables, so its reading keeps none.

**How it answers** is recognised from the answer itself, never from the name:

| The answer | Is taken apart by |
|---|---|
| Blocks between two corners with a class, as Swemotron-HTR and Nemotron write them | `dialect.ts` |
| Blocks with a header that says what they are and where: special tokens, DocTags, HTML with `data-bbox` | `headed.ts` |
| An object in JSON for each region: what dots.ocr writes, and the app's own form | `json.ts` |
| Text or Markdown, without places | `plain.ts` |

All of them give the same blocks. `markdown.ts` brings what stands in them into the signs that `text.ts` reads, and
`classes.ts` the names of their kinds to our 15 classes.

- **The app's own form** is for models that it does not know (`regions.ts`). They give the text alone, unless a person
  asks for regions. Then the words behind the prompt describe the form, and `response_format` has it as a JSON schema for
  servers that can hold a model to it. Both are in [the guide](../getting-started/other-models.md#ask-for-regions). What a
  region is and where it stands come before its text, so its box is drawn while the text is still being written. The
  answer is therefore read as it comes, sign by sign (`json.ts`). One that breaks off keeps the regions that it had, and
  it may have a fault that `JSON.parse` would stop at.
- **A model of ours under a name that says nothing** is found out by asking: Swemotron-HTR and Nemotron answer an empty
  picture with a corner. That is done once, after a person has connected the server, because a server like Ollama loads
  the model for it.
- **An answer that repeats itself** is ended by the app (`hasRunAwayOnPage` in `loops.ts`). Each server has
  rules of its own against repeats, and vLLM's change from version to version.
- **Certainty** comes with every token from vLLM, llama.cpp and Ollama alike, and so every word has its own.

### Word positions

For every word of a reading the reader also says where on the page the model looked while it wrote it, so that the
interface can point at a word. No second model does this: the decoder's own attention is read out.

- The decoder graphs in `frontend/app/static/decoders/` have an output for it, `row_shares`: for every token, how its
  attention was spread over the image's cells (64 x 16 pixels of the model's canvas). They have no weights: they use the
  pack's own weight file. `graphs.json` ties each to the published graph that it was made from.
- `lib/reader/runner.ts` gathers them, `words.ts` in `@ra-atr/reading` turns them into a box for every word and the
  cells it was read from, and `reader-document.ts` (`applyWords`) puts both on the lines as `words`, in page pixels.
  While a page is read they come after every step, and light it up.
- The packs `fast32w16d` (the default), `fast32w16` and `q8v` have such a graph, and with them the packs that share
  their decoder. With `fp16` (the CPU pack) and `fast16`, or when the graph cannot be loaded, the published graph reads the
  page: lines have no `words` then, and every score is fetched from the card.

### What a page of blocks is

- A block is a `LineGroup` with `reader: true`, its class, and the block's rectangle. Each line of its text is
  a `Line` whose `bbox` is **the block's rectangle**: the model gives no line positions, and nothing may draw
  or export one. The viewer draws the block, and the exports are at block level (ALTO `TextLine` without coordinates,
  PAGE `TextRegion` with the text as its own `TextEquiv`).
- A table's row is one line whose cells are kept apart by tabs.
- Every read is recorded on the page (`reads`): the whole page, or a region the person drew, which is cut
  out and read as a page of its own. Reading a page again repeats its region reads where nothing else is on it
  (`rereadPlan` in `reader-document.ts`), and else reads the whole page.
- **A region that a person drew has two rectangles**: the frame, which is kept with the read, and the box that the model
  drew round the text it wrote, which is what the page shows. The words are laid on the ink in the box: in a frame with a
  margin of 2 % of the page's width, 80 instead of 97 of 100 printed words would come into their place. Read again it is
  in the frame (`frameOf` in `engine/regions.ts`), because a box can leave out what the model passed over, as the last
  column of a table.
- A person can move, resize and remove a region (`edits.reshape`, `edits.remove`), and so a line that has a box of its
  own. Its text stays until it is read again in the new place; a region then keeps its box, its name and its place in the
  order.
- A block of a model that does not say where it reads has no rectangle. The page then says so (`placeless` in
  `workspace/read-notes.ts`), and a region that is read later is added beside its text: nobody knows which lines it
  replaces.
- A region replaces the lines that stand in it, whichever engine reads it (`engine/regions.ts`). Their block is divided
  there before the reading begins (`makeRoom`), so that what the region brings is written in its place from the first
  letter (`gap` of the page). Afterwards it becomes one block again when the same model wrote both. A reader block's
  lines stand where their words do. Where no word of it has a place, as from a server that does not say where its model
  looked, the block goes as a whole, and the person is asked first.
- A read that hits the length limit, or breaks off inside a block, is marked incomplete, one the person stopped is marked
  stopped, and a page too large for the graphics card offers "Read it smaller".
- Pages with blocks are **not saved to the search backend**: its format has a box for every line and no
  field for a block's class.

## Where a word is

The interface can show any word on the page, whichever model read it. A model says at most about where it looked, and a
line detector only where the line is, so the words are laid on the page's **ink**
(`packages/reading/src/word-places/`): where the lines run, where the white between the words is, and then the cheapest way
to cut a line's ink into the words that its text says there are. It is done when a page is read or opened, and again for a
line that has been corrected. It takes 0.3 to 0.5 seconds for a page of text, and 2 for a dense ledger. A worker does it in
the app; the [reader in a chat](mcp.md#the-app) has none, and does it in steps with the page drawn in between.

Print needs more than that, as Nemotron writes a paragraph as one line, however many rows it has:

- **Rows** (`rows.ts`). A block that is higher than its text is wide is looked through for rows of ink, which repeat at an
  even distance. Rows with white between them are taken as they stand. Those of a hand, whose long letters reach into the
  next row, are found through where the model looked.
- **Which words stand on which row** (`divide.ts`) is worked out from how wide the words are and where the model looked for
  them. A word may go on in the next row; it is then shown where most of it stands.
- **Tables** (`table.ts`) are laid out column by column. A row that the model wrote need not stand on one line, as a cell
  can have several. Where there is white between the lines of a column, they are taken from the ink; where a hand has
  left none, from where the model looked in each cell (`looks.ts`).
- **Sizes of writing** (`page.ts`). A heading and the small print under it are laid out apart, each by the size of its own
  letters.
- **Light writing on a dark ground** counts as ink where the ground of a block is dark (`ink.ts`).

How good it is was measured on four sets of pages:

| Pages | In the right line | The middle in the right word |
|---|---|---|
| Handwriting: 100 pages whose lines are known, four of them with their words | 99.5 % of 16,276 words | 94 % of 482 words |
| Handwritten tables: 144 whose rows are known | 95 % of 13,165 words | not known |
| Print: 33 pages of [olmOCR-bench](https://huggingface.co/datasets/allenai/olmOCR-bench), whose PDFs say where each word is | 98 % of 22,650 words | 97 % of 22,650 words |
| Print: 53 pages of the same, not looked at while this was made | 96 % of 17,102 words | 95 % of 17,102 words |

It does worst where text does not run in rows, as the numbers and names strewn over a chart, and in headings that stand over
several columns of a table.

These places are **estimates, not measurements**. A PDF has its unseen text there, for a search to mark the word. No other
export (ALTO, PAGE, JSON, text) and no saved transcription carries them, and none has the attention;
`frontend/packages/document/src/export.test.ts` checks that.

## How sure a reading is

`confidence.ts` in `@ra-atr/reading` has the one definition, for every engine: a word's certainty is the probability of
all its tokens together, and a line's the mean of its words'. A word below 70 % and a line below 80 % are shown as
unsure. How far to trust it was measured, and the numbers are in that file: Swemotron-HTR is right about as often as it
says, Swedish Lion 2024 less often.

What a person has corrected or found right has no certainty any more. In a table that goes cell by cell: the words of a
corrected cell lose theirs, the other cells of the row keep their doubts, and the row counts as seen to once none is
left (`isSeen` in `@ra-atr/document`, `library/table-rows.ts`). The average of a region or a page leaves out what a
person has seen to (`certaintyOver`): with it, the average would say more of their work than of the model.

## From a scan to its pages

The page readers were trained on single upright pages, and an opening read whole comes out worse than its two pages read
one after the other. So two small networks look at every scan before it is read (`pagesOn` in `@ra-atr/reading`, run by
`worker-page-finder.ts`): which pages it shows and where the gutter is, and which way up they stand. The scan is then
made into its pages without the file being changed: a page knows which part of which scan it is, and which way it is
turned (`part.ts` in `@ra-atr/document`). In exports the halves are called `<scan>_left` and `<scan>_right`.

The same network says of a scan that it is a cover, a spine or a film card. Such a page is marked, and left out when its
volume is read; it is still read when somebody asks for that page. Of 16,799 scans from about 1,400 volumes it called 408
so, and one of these had a text of its own.

The scans of a folder are looked at in the background as soon as it is open (`scans/scans.svelte.ts`), those in view
first. Of an archive volume, whose pictures have to be fetched, only those that come into view, or are about to be read.
The gallery says how far this is, what came of it, and holds the switches. A scan is one tile there, however many pages
it is made into, so that nothing moves when it is cut.

A person can cut, crop and turn by hand as well (the key ++c++), and what they arranged stays. A scan that has been read
is not rearranged without being asked. Each automatic step can be switched off.

The networks are `Gabriel/diffu-htr-page-prep` at the revision in the package's `finder.ts`; `tools/page-prep/graphs.py`
writes their graphs. According to their author, the cut is right on 95.5 % of 9,084 hard scans of volumes it had not
seen, and of 4,917 pages 7 were turned wrongly.

### Files with several pages

A PDF or a TIFF is one file with many scans in it. `lib/paged-files/` has three functions for the rest of the app: what
is in a file (its pages, or the size of its picture), one page as a picture, and a small copy of one. A file that is a
picture already goes through the same three, so nothing else asks what kind it is.

**The file stays as it is.** The volume knows which of its scans are pages of which file (`documents` in
`library/shelf.ts`), and a page is drawn when it is looked at or read. A PDF of 500 scans is open after 0.4 seconds
that way, and takes no more room than the file. Making pictures of all its pages would take minutes, and several times
the room.

- **PDF** is read and drawn by [pdf.js](https://github.com/mozilla/pdf.js), in workers. All PDFs share the worker that
  reads: to start one takes 80 ms, to open a small PDF 1 ms, and a folder may hold hundreds. A page is drawn as finely
  as text is scanned, 300 dots an inch, with 16 million dots at most.
- **In WebKit the window draws the page itself** (`WITHOUT_BITMAPS` in `pdf.ts`). There a picture that goes from the
  worker that reads to the one that draws arrives empty, without an error, and a scan came out white. It takes about a
  second a page, and holds the window for up to half of it.
- **TIFF** is read by code of our own (`paged-files/tiff/`, worker `worker-tiff.ts`). The libraries that were tried lack
  kinds that archives have, or show them wrongly: fax codes of all three sorts, JPEG with colours as they are, 16 bits,
  tiles, colours apart from each other, all eight ways to turn a page. It reads these from the file as they are needed,
  and was compared with the true picture for 47 kinds. What it cannot read, it refuses with the reason, and the page says
  that it cannot be shown.
- **A file is known by its first bytes**, not by its name.

The fonts that pdf.js brings for PDFs without their own are copied into the site, but for the four that stand in for Arial
and Helvetica: they are under the GNU General Public License. The computer's own sans serif is used instead.

### Folders larger than the memory

A browser gives a page files that it reads when somebody asks for them. The desktop app gets paths, and **`DiskFile`**
(`lib/disk-file.ts`) does the same with those: it reads as much of a file as is asked for, at the time. A PDF, the list
of pages in a TIFF and a saved volume are read in parts, a picture as a whole when it is copied. `DiskFile` has the
methods of a `Blob` that the app uses, but it is none: where the browser itself takes a `Blob`, the compiler refuses it,
and `asBlob` reads it whole there.

- **The size of most pictures is known when the volume opens.** A JPEG has it in its first bytes
  (`library/jpeg-size.ts`), and a PDF or TIFF is asked for it. So the gallery knows the shape of the scans, and its tiles
  do not change under the person's eyes.
- **What a person looks at comes first** (`library.hurry`). The small pictures of a volume wait for those in view, for
  files that are being copied, and for a volume that is being saved.
- **A file that cannot be read any more does not hold up the others.** The library notes it (`#lost`), and goes on with
  the next. `shell/lost-files.ts` tells of all of them at once, and `library.copyAgain` tries them again.

## When something breaks

- An error travels from a worker to the page with a name (`trouble.ts`): the card's memory is full, the card computes
  wrongly, the model's computation failed, the download was cut off. `engine/failure.ts` puts servers' problems beside
  them, and `engine/FailureNote.svelte` says each in plain words, with what the program said behind a fold.
- **An engine that breaks down is started again by itself**, and the page is read once more: a browser can lose the
  graphics card at any time, when the computer wakes up or another program takes its memory. After two pages in a row it
  stops, says why, and offers to try again.
- A busy server (429 or 503) is asked again for a while, after the time it names. If it stays busy, or a proxy says that
  nobody is behind it (502 or 504), the fault is the server's and not the page's. A 500 is about the one page.
- **What is only away is waited for**: a server that does not answer or stays busy, and a model whose download was cut
  off. The engine's phase is `away` then. It is tried again after five seconds, then after twice as long each time, up to
  five minutes, and at once when the network is there again or the person comes back to the window
  (`engine/absence.svelte.ts`). Whoever asked for the engine (`ready`) simply waits longer, so the pages keep their places
  in the queue. Those that were in hand are read once more from their beginning. What a person has to put right, such as a
  wrong key, stops the reading as above, and "Try again" goes on with what is left.
- **A server that only says nothing may be well or gone.** A page can take minutes, and those of others may come first.
  But a tunnel holds the connection to a server that is no longer there. So after a minute without a sign it is asked for
  its models, and any answer will do. If it gives none for 14 minutes, it counts as away (`silence.ts` in
  `@ra-atr/reading`). That is so long because a simple server answers nothing else while it works on a page.
- **The archive's pictures are waited for in the same way** (`reading.picturesAway`). A page whose picture does not come
  goes back to its place in the queue, and pages from a person's own files are read meanwhile. One picture alone says
  little: the archive is away only when it gives none of three others from the volume either (`library.isStillToCome`).
  If it gives them, it is asked once more for this one, and then the page has failed.
- **A streamed answer that ends without saying why** (`finish_reason`) comes from a server that never says it, or from
  one that is gone. WebKitGTK does not tell the two apart: when a server is killed between two pieces of its answer, the
  body counts as whole there. So the app asks the server for its models. If it answers, the page is marked incomplete;
  if not, the app waits for it and reads the page again.
- The runtime reports a lost card and full memory only on the console, so the workers listen there (`watchGpu`).
- **What nobody caught** comes in at `log/faults.ts`: errors and failed promises, of the page and of every worker. What
  was given up on purpose and errors of browser extensions do not count. One notice tells of it, however often it happens
  (`log/tell-fault.ts`). Where a part of the app could not be fetched because a newer version has been put up, it offers
  to load that one.
- **A page that cannot be drawn** has `routes/+error.svelte` in its place, by way of `handleError` in `hooks.client.ts`.

### The log

What somebody may want to know later goes through `note()` in `log/note.ts`: that something was done and how long it took,
or that it went wrong. The workers note in the same way as the page, and whoever starts a worker listens to it with
`overhear()`, which also takes up that it died.

- **A note holds nothing of the person's.** It has a name out of a fixed list, a sentence that stands in the code, and
  facts that are numbers or words out of short lists. Only the message of an error can hold more: a library may put the
  name of a file or an address into it. So what goes out of the log, to the clipboard or into a report, passes
  `leaving()` in `log/leaving.ts`, which takes out addresses, paths and all that stands in quotes. An error of the app's
  own that names a file or a volume does so at its end and in double quotes.
- **It is kept for three visits** in local storage (`log/visits.ts`), with 300 notes of each at most. When there are
  more, those that tell of no trouble go first.
- **A visit that broke off is known by its lock.** A browser that runs out of memory ends a tab without an event. So the
  app writes down that a model in the browser is being started, or reads, and holds a Web Lock for as long
  (`busyWith()` in `log/log.svelte.ts`). A former visit that is still busy, and whose lock nobody holds, was cut off:
  `log/tell-broken-off.ts` says so once.
- **A report is the address of a new issue on GitHub** with the text in it (`log/report.ts`), so nothing is sent before
  the person sends it there. GitHub answers with an error when that is longer than some 6,000 letters (tried on
  25 December 2026). Then only the last lines of the log go along; the dialog says so and can copy all of it.

### Telemetry

[Telemetry](../getting-started/telemetry.md) is the same notes, sent on to whoever runs the app, where they have asked for
it.

- **`telemetry.json` asks for it**, a file beside the app that is `{}` in the repository. The container writes its own when
  it starts (`.docker/telemetry.sh`). It is read at each start of the app (`telemetry/telemetry.svelte.ts`), so one build
  serves everybody. What sends (`telemetry/exporting.ts`, with OpenTelemetry's packages) is loaded only if it is asked for
  and the person has not said no.
- **`telemetry/signals.ts` decides what goes out and under which name.** Work that says how long it took becomes a span,
  everything else and every error a log record. A fact that is new in `Facts` does not compile until it has a name there,
  or `null` to stay behind.
- **Nothing is counted in the browser.** A visit's own counters would be a metric series of their own, which ends with the
  visit. The collector makes the metrics from the spans of all visits (`telemetry/collector.yaml`).
- **The names stand in four places**: the app, the collector, the dashboard and the document. `make telemetry-check` sends
  notes through the real ones and asks the dashboard's own queries for them (`frontend/app/tests/telemetry.test.ts`). It is
  a workflow of its own on GitHub, for changes to any of these.

## Long readings

A volume can take hours on the graphics card of a laptop. Nothing about the run itself is stored: each page is kept as
soon as it is read, and whoever asks for the volume again has the missing ones read.

- **The time that is left** (`engine/time-left.ts`) is what the last 20 scans took on average, for each scan that waits.
  It is told in scans, since one that waits may yet be cut into two pages, and leaves the first one out, which has the
  start of the engine in it. It is said from three scans on, or as soon as they have taken half a minute.
- **The computer stays awake** (`shell/awake.svelte.ts`) with the browser's
  [screen wake lock](https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API). A browser gives it to a window that
  can be seen and takes it back when that is hidden. WebKit refuses it until the person has pressed something, and within
  another page it needs that page's leave, which huggingface.co does not give. So it is asked for when the work starts,
  and again when the window comes back or something is pressed; where it cannot be had, the switch says why.
- **Whoever is in another window is told** (`shell/bell.svelte.ts`), if they have asked for it: that a run is over, that
  the engine has given up, and that a run has waited for five minutes. `notify.ts` shows it, as a page's
  [notification](https://developer.mozilla.org/docs/Web/API/Notification) or as the desktop app's. What is no longer so,
  or has been seen because the person came back, is taken away again; the desktop app can do that only on Linux. A
  browser asks for leave only when something was just pressed, and gives none to a page inside another site's. The
  desktop app also shows on its icon, in the taskbar or the Dock, how much is done (`atWork.share`).
- **A tab behind others is not put to sleep** while it holds a Web Lock. To save energy, Chrome
  [freezes tabs](https://developer.chrome.com/blog/freezing-on-energy-saver) that have been hidden and silent for five
  minutes. For the desktop window on a Mac `backgroundThrottling` in `tauri.conf.json` is to do the same; it has not been
  tried there.
- **The model leaves the memory** ten minutes after the last page (`shell/rest.svelte.ts`), as it holds several GB of it.
  The page does that by ending the model's worker, and the next reading starts it from the files on the computer. A model
  whose files are not kept there stays, since it would have to be downloaded again.
- **Closing the window asks first**, but only while something would be lost. `shell/at-work.svelte.ts` says what that is,
  and `askBeforeClosing` in `computer.ts` asks: a browser in words of its own, the desktop window in the app's. That
  window can be closed without an answer when the page has none to give (`src-tauri/src/closing.rs`).

## What the browser keeps

Nothing of it leaves the browser.

| Where | What |
|---|---|
| IndexedDB `ra-atr` | The open volumes, what was read on their pages, the pages' other texts, the pictures from the computer and all small pictures, each kind in a store of its own (`library/shelf.ts`). Pictures are written once: Safari drops the file behind a picture whose record is written over |
| Cache Storage | The line models, and the networks that look at scans. In the desktop app on Linux: the folder `models` |
| Origin private file system | The page readers' weights |
| Local storage | Choices: language, theme, engine, widths, colours, the export format, whether telemetry may be sent (`kept.ts`). For a moment also the line that was just corrected, until IndexedDB has it. The log of the last three visits (`log/visits.ts`) |
| Session storage | The key of a connected server with its address, for the visit |

Where storage is turned off, the app works and forgets. What the browser does not take, because the disk is full, is
tried again every ten seconds, and "Kept on this computer" says so until it is there. Pages that changed are written in
one transaction: a window that is being closed gets a single one done, however many pages are in it, and not always
several.

A browser may clear all of it when the disk is full, and Safari does so after seven days of use without a visit. The app
asks it to keep the data (`navigator.storage.persist()`), and where it has not promised to, the tooltip of "Kept on this
computer" says so.

A new version of the app may need another store in the database. The browser adds it only when no window with an older
version has the database open. The new window then says that it waits for the other one to be closed, and goes on by
itself once it is. An older window that has lost the database to a newer version says that it keeps nothing any more, and
offers to load that version (`shell/OtherWindows.svelte`).

### A volume as a file

With no server, a file is how a volume gets to another computer. `library/volume-file.ts` describes the format: a ZIP with
the opened pictures as they were, one JSON file per scan with the same record that IndexedDB has, and one for each other
text of its pages. `library/zip.ts` writes and reads it without holding it in memory: the pictures go in as the browser's
own references to files, and are read when each is asked for. It writes 64-bit sizes where they are needed; a file of
4.5 GB was written and read.

- **What a file says is not trusted.** It may be damaged, or changed by somebody. `library/saved-shape.ts` has a rule for
  every field and makes a new record of those that pass. A page that lacks something is left out and named, and a field
  that is not known here does not get in, such as an address for the page's picture. A field that is added to the types
  has to get its rule there, or the app does not compile.
- **A volume keeps its id** on every computer, so that opening the file of one that is open is noticed. The person is
  asked, and one takes the place of the other. Merging would have to know which of two texts of a line is the later one,
  and the record does not say.
- `version` in the file is raised when an older app could no longer read it. The older app then says that the file is of
  a newer version.

The records of 500 read scans are about 90 MB. They are kept eight scans at a time, so that the window does not stand
still, and copied by `library/plain.ts`, which shares the lists of numbers that never change.

## Files that libraries fetch

ONNX Runtime and pdf.js fetch parts of themselves while they run. They get them from this site, `/ort/<version>/` and
`/pdf/<version>/`, where `frontend/app/scripts/copy-runtimes.mjs` copies them from `node_modules` before `dev` and
`build`. The version in the path keeps a cached `.wasm` from meeting a newer script. The condition
`onnxruntime-web-use-extern-wasm` in `vite.config.ts` keeps Vite from putting the runtime's files (62 MB) into the build a
second time.

There are three builds of the runtime, and a visitor fetches one: the plain one for the line models, and for the models on
the graphics card one of the two with WebGPU, the smaller one in Chrome and Edge (`lib/ort-build.ts`). The desktop app on
Linux and macOS leaves that one out, because its window cannot run it.

A web server in front of the site has to do three things, as the image's does (`.docker/nginx.conf`, which the chart
repeats in its `configmap.yaml`):

- serve `.mjs` as JavaScript, which nginx does not by default;
- send the two headers that let a page use several threads (`Cross-Origin-Opener-Policy: same-origin` and a
  `Cross-Origin-Embedder-Policy`);
- let browsers keep `/_app/immutable/`, `/ort/` and `/pdf/` for good, whose names change with their content, and have them
  ask for everything else at each visit. Compressed, the runtime with WebGPU is 9 MB instead of 29, and in Chrome and Edge
  5 instead of 18.

**A private Space of Hugging Face** opens the app in a frame, with a signature in the address (`?__sign=…`). It refuses
every request that carries the signature neither in its own address nor in that of whoever asks. So the app's address
keeps it (`lib/private-space.ts`), and workers and the stylesheet get it into theirs, because they ask for files by
themselves. Each part of the app is asked for by the page before a script imports it (`modulePreload` in
`vite.config.ts`).

## The interface

| Route | What it is |
|---|---|
| `/` | The volumes as cards, and the places to open pictures or an archive volume |
| `/viewer?volume=…` | A volume's pages side by side (`workspace/Gallery.svelte`): what is read, what is left, search through all of it, pages picked for reading or export |
| `/viewer?volume=…&page=…` | One page (`workspace/PageView.svelte`): the picture with what was found marked on it, and the text beside it |
| `/catalogue` | The archive's catalogue, where the app runs with the search backend |

- `lib/shell/` is the frame round every page: one row with the path to where one is (`Trail.svelte`), what reads and how
  far it is, and settings.
- `lib/start/`, `lib/workspace/` and `lib/catalogue/` hold the parts of the routes above.
- `lib/keys.ts` is the one table of all keys. The handlers ask it what a key does, the buttons show their key from it, and
  the list under ++question++ is made of it.
- `lib/ui/` holds components that know nothing of this app and could move to the design system.
- `lib/i18n.svelte.ts` holds every text in English and Swedish, in one typed table.

**A first visit has something to look at.** The examples (`library/examples.ts`) are a volume like any other, whose pictures
and readings come with the app (`static/examples`). `tools/sample-reading/README.md` says how to read them anew when a
model has changed.

**No text is written over the page.** The picture stays readable: blocks, lines and words are framed, the text stands
beside it, and pointing at a line or a word in one lights it in the other. What is drawn is the person's choice: regions,
lines, words or the attention, in their colours, or nothing. What a person points at or searches for is shown in any case.

**The text is a tree** (`ui/tree/`, `workspace/text-view.svelte.ts`): blocks with their lines, searched and filtered by
class, certainty, length and what is left to check. The same search and filters go over a whole volume in the gallery.
A printed page can have five hundred lines. The first sixty rows are drawn at once and the others in the frames after
that (`firstRows`), and a row gets its tools when it is pointed at, chosen or has the keyboard: all at once would hold the
window for the better part of a second each time such a page is turned to.

**There is one search** (`packages/document/src/search.ts`) for a page, the gallery, the catalogue, the reader in the chat
and the assistant's tools. It goes through the text itself and needs no index. In a volume of 888 read pages each letter
that is typed holds the window for 20 to 70 milliseconds, and the first one, before which every page's text is made ready,
for a quarter of a second. A region is searched as running text, so that a word is found over the end of its line, and a
table row by row.

Old spellings are found by rules (`spelling.ts`). They bring a word down to what *kvarn*, *qwarn* and *quarn* have in
common, and that is compared. Similar words (`alike.ts`) differ from it in one or two letters. Both were measured on 757
lines from 1654 to 1899, as the Swedish Lion 2026 read them, with every word of four letters and more searched for:

| | Places of the word that are found | Right, of what comes on top |
|---|---|---|
| Letter for letter | 69 % | |
| Old spellings too | 80 % | 94 % |
| Similar words too | 92 % | 7 % |

So old spellings are found by themselves, and similar words when a person asks for them. Of these only the ones that the
model was less than 95 % sure of are shown, where it says how sure it was.

**A gallery of hundreds of scans** has a place for each of them from the start, all of one size, and only those near the
view have something in them (`ui/near.ts`, which the page strip uses too). So nothing jumps when one scrolls, and coming
back to page 500 takes as long as to page 5. When the tiles change their size, the scan at the top of the view stays
there. `workspace/gallery-layout.ts` works the size out from the view, the number of columns and the shape that most
scans of the volume have. It is not left to the browser, which keeps the last height of a row whose contents it skips:
after another number of columns was chosen, the list had rows of two heights.

**A card in the gallery shows the page, not its text.** Pages are recognised by how they look, and the regions on them
show at a glance whether the model saw what there is. Text stands there only while something is searched for. Then the
lines with it are shown, and `foundLines` in `@ra-atr/document` says where it is on the picture: at the word if the
model gave its place, else in its line, else in its region. The small pictures are 440 pixels high. On a card that is
larger than that, a sharper copy takes the place of the small one as soon as it is there (`library.largerPicture`).

**The page goes along with the text** (`viewer/view.ts` in the viewer's package). It moves only when what was chosen is
not in view or too small to read, and only the way that it has to. It zooms to what suits all the lines of the page, so
that it does not zoom at every step from line to line, and it leaves no part of the stage empty while a part of the page
is cut off.

**The page glides** (`viewer/motion.ts`). A notch of the wheel, a key and a button are eased, and a page that is let go of
while it moves rolls out. To a place that the app shows, it flies on the path of
[van Wijk and Nuij](https://doi.org/10.1109/INFVIS.2003.1249004), which draws back a little on a long way, so that one sees
where it goes. That takes 0.6 seconds at most. A trackpad is followed as it is. For who has asked their system for less
motion, all of it happens at once.

**A line is corrected under its own writing** (`workspace/LinePicture.svelte`): the piece of the page's picture that it
stands on, or in a table the piece with the cell. The word that the caret is at is chosen as if it had been pointed at,
so it is lit there and on the page. That holds for as long as the field has as many words as were read.

**A table is shown as one**, in the list and in the running text. A row is a line, its cells are kept apart by tabs, and
`cellOfWords` in `@ra-atr/document` says for all of the app which cell a word stands in. A cell that is pointed at in one
place lights up in the other: on the page it is the box round its words, as no model gives the places of cells. A row is
corrected cell by cell.

**A table can have the whole window** (`workspace/LargeTable.svelte`, `TableGrid.svelte`). There the keys belong to the
table, so a letter begins the chosen cell anew. In the list of lines the same letters are the app's shortcuts. There is
always a chosen cell, and the page above follows it.

**A table that went wrong is told by its rows' numbers of cells** (`fitOf` in `workspace/pieces.ts`). The number that
most rows have is the usual one, and a row with another is odd until a person has found it right. Rows of a single text,
such as a heading over the whole width, do not count. If more than one row in four is odd, the table is in doubt, and
the button that opens it says so.

**How a table is built can be changed** (`workspace/table-changes.ts`): the rest of a row moved, cells, rows and columns
put in and taken out, rows broken and joined. Each change is a function from the rows to new ones, and
`edits.changeTable` makes one step of it that Undo takes back. The words go along with their cell, so the page still shows
where each of them stands, and a cell that was in doubt still is. A new row has no place on the page, as nobody knows it;
the page stays beside the row above it.

Such a change moves what the model had read, and is no mistake of it. So the rows keep all of that between them (`read`):
of a row that is broken the first part has it, and the second an empty text; a row made of two has both, each in a line of
its own. **Compare the readings of a volume** then measures the model as before.

**Two texts of a page stand beside each other** in a view of their own (`workspace/CompareView.svelte`): a row for each
line of the page, with what the other text has for it. One colour stands for what differs, in both texts and on the page.
How sure the model was, the search and the filters are left out there, because they would point at other things.

`compareTexts` in `@ra-atr/document` goes through the words of both in reading order, whatever line they stand in: two
models rarely break a page into the same lines. It looks for the fewest letters to change, and finds a line that the
other text has in another place. How a word is divided at the end of a line does not count, as every transcription has
its own sign for that.

On the full screen (`FullComparison.svelte`) the page becomes a small map (`CompareMap.svelte`), and every line that
differs has its piece of the page above it, all of them in one scale.

**The second text comes from the dialog that chooses a model** (`shell/EngineDialog.svelte`). It can be opened for a
page (`engineDialog.show(page)`), and then it has the chosen model read that page. A model that has read the page
already cannot be taken: it would say the same again (`isAsReadBy` in `engine/page-status.ts`).

**A line that is taken from the other text is a corrected line** that also has the name of that text (`takenFrom`). It
loses the name when a person writes something else in it.

**The readings of a volume are measured** in a window of its own (`accuracy/Accuracy.svelte`). `accuracy/texts.ts` says
which texts each page has and which of them can serve as the ground truth, `accuracy/measure.ts` compares them with
`measureText` of `@ra-atr/document`, page by page, so that the window can be closed at any time. A text that a person has
corrected still holds what the model had read (`asRead`), and that is what is measured. The figures are not kept: they
are worked out anew each time. It takes about four seconds for a thousand scans with two readings each.

**A box can be changed on the page.** The chosen region has a frame whose edges and corners are pulled with the pointer
or the arrow keys (`Frame.svelte` in the viewer's package), and a bar that moves it, has it read again or removes it. The
page itself does not move meanwhile. After such a change a notice offers to take it back; it goes away with the change it
speaks of (`workspace/change-notice.svelte.ts`).

**Reading goes on out of sight.** The header says how far a volume is on every page of the app, and a notice tells when a
reading has ended while the person was elsewhere (`shell/ReadingEnds.svelte`).

**What the app says by itself moves nothing.** A start, a question, a lost server or a failure can last for hours. The
notice about it lies over the pages, in the corner where the passing ones come (`shell/EngineNotice.svelte`), and those
stack above it. A person can close it: the header's button still says it in short, and the dialog behind that in full.
Only a page without a text says it itself, in the place where the text will be (`workspace/NoText.svelte`).

**The three panes** (`ui/panes/`) keep the sizes that a person gives them, in pixels, and can be shut. Until then the text
gets what an upright page at full height leaves free, up to 800 pixels. In a window that is narrower than 768 pixels, and
not much wider than high, the text stands below the page instead of beside it, with sizes of its own.

How it is used, with all keys, is in [Using ra-atr](../getting-started/using.md).

### For everyone to use

- Whatever a pointer does, the keyboard does: the text is one stop of the Tab key, and moved through with the arrows.
- **One tooltip serves the whole app** (`ui/tips/`). It says what a screen reader is told: a control's name, its
  description and its key (`aria-label`, `aria-description`, `aria-keyshortcuts`). So a control is described once, and what
  is missing from the tooltip is missing for a screen reader too. It comes up on hover, on keyboard focus, and under a
  finger that is held down.
- `bringIntoView` (`ui/into-view.ts`) scrolls to things. The browser's own `scrollIntoView` moves the place that the Tab
  key goes on from.
- `app.css` has rules for high contrast (`forced-colors`), where the browser paints over the marks for what is chosen and
  what has the focus.

### The page viewer

`@ra-atr/page-viewer` draws the page's picture and its marks on one WebGPU canvas. Its renderer is Riksarkivet's
workbench's; `packages/page-viewer/PROVENANCE.md` says which files. The app mounts `PageStage`, gives it the page, and
shares a `PageFocus` between it and the text: what is pointed at and what is chosen. `ScanStage` is the same picture with
the cut and the frame that a person pulls.

It draws when something changes and otherwise rests. The settings menu can show how many frames a second it draws, and
how long each takes on the processor and on the graphics card.

The start page does not wait for any of this. The stages, and the code that draws with WebGPU, are fetched while the start
page is there already, or when a page is opened. What the rest of the app needs of the viewer, such as its keys and the
colours of the marks, comes from `@ra-atr/page-viewer/light`. `start-is-light.test.ts` follows the imports of the start
page. If something heavy comes among them, it fails and names the way to it.

Without WebGPU the same component draws the same page on a 2D canvas (`viewer/flat-picture.ts`), because the line models
run without a graphics card and their pages must be seen. It goes over to that canvas, too, when the browser loses the
card and gets no other. WebKit on Linux skips pixels where a canvas draws a picture much smaller than it is, and pen
strokes come out in pieces. `media/image/halves.ts` notices that and halves the picture first.

### Exports

`@ra-atr/document` writes a page as Word, PDF, plain text, Markdown, Excel, CSV, ALTO, PAGE, hOCR, TEI and JSON
(`exportPages`), one file a page or one for the volume. Its tests check ALTO and PAGE against the formats' own schemas.
A region's lines are written in the order that the region has them (`lineIds`), as they are shown beside the page, and a
line that a person has corrected or found right has no confidence.

**Tables have a format of their own** (`formats/tables.ts`), as the other CSV has a row for each line of the text. The
file of one page is the bare table, ready for a spreadsheet. In a file for several pages, columns before the cells say
which page and which table a row is from. Pages without a table are left out.

**Word and Excel files** are a few XML files in a ZIP (`formats/office.ts`). They are written without a library, which
keeps the app small. `documentParts` makes the headings, paragraphs and tables of a page, and `sheetsOf` the sheets. The
window shows the same parts and sheets as a preview (`outlinePage`). Three rules are easy to break:

- Word [takes at most 63 cells in a row](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oi29500/232ad787-a044-4a52-851d-b4544c285aab)
  of a table, and refuses the file otherwise. A wider table is written as lines, with tabs between the cells.
- Every cell has to have a paragraph, also an empty one. Microsoft's own checker, the Open XML SDK, does not notice where
  one is missing, so `office.test.ts` looks for it.
- A cell of a table is stored as a number only if it is a whole number of at most 11 digits without a zero in front.
  Everything else is text, and Excel then changes nothing in it.

**The unseen text of a PDF** is what a search in it finds and marks. `hidden-text.ts` puts each word where it stands. If
that is not known, the line has its own place, or its share of the block's box: a paragraph is laid out in as many rows as
its letters fill, a table in its columns. A block that has no box either is put on the page's whole area. The app works out
the places of a page's words when the page is opened; for a PDF it does so for each page in turn
(`workspace/pdf-pages.ts`).

On 142 printed pages, the engines of Chrome, Firefox and Evince find 99.5 % of the words, and their mark touches the right
word for 97 %. With the boxes of the blocks alone it is 62 %. How close together words and letters may stand before one of
the three runs them together is in `hidden-text.ts`.

PAGE XML wants an outline for every region. One without a box gets the page's own, with `conf="0"` and a comment that says
so.

A format is a file in `packages/document/src/formats/` and a row in the table in `export.ts`; the dialog and its preview
take it from there.

### Imports

`readTranscription` in `@ra-atr/document` makes regions and lines of a file's bytes: PAGE XML of every version, ALTO from
version 2 on, and plain text. A format is a file in `packages/document/src/import/` there. What is XML and no page, as the
`mets.xml` that Transkribus puts beside its pages, gives nothing and is passed over.

`app/src/lib/transcriptions/` finds the scan for each file (`match.ts`) and puts the text on it (`take.ts`). A file goes by
its own name first, then by the picture that it names, and among scans of one name to the one in the nearest folder. Its
places are brought to the size of the scan here (`content.ts`). The text of an opening that is cut already is shared out
between the two pages.

An imported text is a text of the page like one that was read, with the file's name where the model's would stand
(`made.file`). So it is compared, corrected, undone and saved like the others. Pictures that are opened together with their
transcriptions get the texts before anything looks at the scans: one that has text is not cut by itself, and the page
offers it instead.
