# Where this folder comes from

The files here are the model-facing code of the page reader's upstream demo, taken from the repository
`Borg93/diffu2`, folder `demo/`, at commit `8f4686fca9b2f2e0423f2da04314d1eae4c4b721` (15 December 2026). They read a page with
`Gabriel/diffu-nemotron-parse-htr`, or with NVIDIA's `Nemotron-3.5-Parse`, which has the same architecture, on
onnxruntime-web 1.31.1.

What a program without a window needs as well stands in the package `frontend/packages/reading/src/`. The tables below
name those files with `reading/` in front.

**Licence.** The upstream repository carries no licence file. That this code may be published with ra-atr
(Apache-2.0) was checked by ra-atr's owner, who confirmed it on 15 December 2026; the branch was published
after that. A licence file upstream would replace this note. The confirmation covers that commit. What is newer comes
from the model's own public repository, which has a licence: see [New here](#new-here).

ra-atr's own code for the reader (state, start screen, documents, exports) lives outside this folder. The formatter
skips this folder and `reading/preprocess.ts` (`frontend/.oxfmtrc.json`), and the lint rule `no-useless-assignment` is
off for the folder (`frontend/.oxlintrc.json`), so that a later upstream change can be diffed in.

## Unchanged

Byte for byte upstream's `demo/src/lib/reader/<name>`:

| File | What it is |
|---|---|
| `reading/preprocess.ts` | the processor's resize and normalisation, the position weights |
| `fast-decode.ts` | a faster tokenizer decode |
| `selfcheck.ts` | the probe's judgement and the ladder that picks the pack |
| `gpu-kind.ts` | the WebGPU adapter in words |

And `frontend/app/static/selfcheck/` (`probe.json`, `probe_f16.onnx`, `probe_f32.onnx`, `expected.bin`): upstream's
`demo/static/selfcheck/`, byte for byte.

## Changed

Changes are marked `ra-atr` in the code.

| File | Change from upstream's |
|---|---|
| `reading/dialect.ts` | upstream's `answer.ts`. The cleaning of the answer is in `cleaning.ts`, which does more; `dialectBlocks` gives the blocks with where each one's text stands in the answer, one that is still open among them. `boxToPixels` is in `reading/answer.ts` |
| `download.ts` | `openStore` takes the folder's name, so that each model has one of its own; a file that is kept is not kept in the browser's own cache as well; its name has a hash of its address too, by which a whole copy is found when the server does not answer (`copyOf`), and copies under upstream's names are taken and renamed; `keptJson` keeps the tokenizer's files; what arrives goes to its place on the disk at once, a download that was cut off goes on where it ended (`recordIn`), and a file is read in parts (`read`, `readNow`) rather than given as one array |
| `draft.ts` | the chooser takes a row's highest scores where it is given them (`highest.ts`), and all of them only where those do not settle the choice; it keeps the probability of each token (`logProbs`), and what it could have been where the model was unsure (`runnersUp`); a rule can stop a block that repeats itself, and have a size of its own for n-grams in the rows of a table; an answer can be made to begin with a table (`asTable`); a table is closed in a row that goes on past the most cells that one has here, and the second time, or the first where a table was asked for, the answer is over (`isLost`) |
| `half.ts` | `halveBfloat16` and `singlesOfBfloat16`: bfloat16 to half and to single precision, for weights that are published in it |
| `runner.ts` | the rule `PUBLISHED` is the one the model's own server reads with since 15 December 2026: no penalty on repeats, and the repetition stop. For the rows of a table it has a size of n-grams that is not that server's (`tableNgram`). Without a draft, tokens are chosen by the same `Chooser` as with one. The vision encoder is an `Encoder` (`encoder.ts`), which tells how far it is and can be stopped, not a session. `Decoded` and `Read` have `logProbs`; with a decoder that says where it looked, `looks`, and `onLooks` while the page is read. Once the answer is over, `speculative` asks the decoder what else its unsure words may be (`others`). With one that gives the highest scores of each row, the others stay on the graphics card (`Scores`), once the warm-up has shown that the card finds the right ones. An answer that is over because the model has lost its place in a table (`isLost`) ends as one at its limit does |
| `speed.ts` | a fast card is tried once more with a larger page (`LARGER`), as `encoder.ts` goes by the estimate there, too |
| `types.ts` | the options `decodersBase`, `encodersBase`, `own`, `rule` and `store`, and `asTable` and `prepared` for a read; `OwnWeights`, `OwnGraph`, `OWN_PACK`; `ReaderWord`, `ReadResult.words`, `ReadResult.logProbs`; the message `looked`; trimmed, see below |
| `reader.worker.ts` | loads a second model from its authors' own weight files (`own`, `sourceOf`), without the draft where only the draft fails the self-check; takes the build of the runtime that suits the browser (`lib/ort-build.ts`), and keeps what it finds out about a card for each build apart; tries the decoder graph with more outputs first and puts the published one in its place when it cannot be had, created or warmed up (`publishedDecoder`); makes a page ready with `prepare.ts`, unless it is given one that is; gives the words of a reading (`wordsOf`) and where the model is looking (`looked`); hands on that a region is a table (`asTable`); says a full or lost graphics card and a session that broke as such (`lib/trouble.ts`), and ends no page with a card that failed in the middle; gets the files from `pack-files.ts`, which has the tokenizer's kept too, so that a model that is here loads without a network; hands the runtime the weights in parts (`weights.ts`) and sends the card its token table in parts; runs the vision encoder in steps (`encoder.ts`) and tries the card for that (`tryCard`), and has the published graph as one where that fails; tells the app's log what goes wrong (`note`, `watchPromises`); ends an answer in which the model goes on with the same few words (`hasLostTheText`); says whether the model that is loaded tells where its words stand (`placesWords`); trimmed, see below |
| `reader.svelte.ts` | `onLooked`; `prepare`, for the page that is read next; an error keeps the name the worker gave it (`lib/trouble.ts`); what the worker tells the log is passed on (`overhear`); trimmed, see below |

### Trimmed

| File | Cut from upstream's |
|---|---|
| `types.ts` | the profiler's request and result (`profile`), the start-up report (`startup`), the `log` message, the options `verbose` and `programs`, the `pixelHash` option and report field, the read result's `programs` and `blocks`, `MENU_PACKS` |
| `reader.worker.ts` | the profiler (`profileGraph`, `profile`, the record of how each session was made), the start-up recorder and every phase it timed, GPU-program counting, forwarding of the runtime's log, the pixel hash |
| `reader.svelte.ts` | `profile` and `log` |

Kept in the worker: the console tap that reads where the runtime placed each node (the self-check counts a probe
whose attention ran on the CPU as failed), the self-check and its ladder, pack and backend choice `auto`, the
draft path, the warm-up, the speed measurement, reads with streaming, cancel, `PageTooLarge`. The options ra-atr
does not set (`cpuGraphs`, `threads`, `bufferLimit`, `matmulFp32Accumulation`, `subgroups`, `validationMode`,
`selfcheckFresh`, `warmup`, `draft`, `authQuery`) are left in place.

Not taken: `startup.ts`, `profile.ts`, every `.svelte` file, `desk/`, `webnn/`, `offer.ts`, `i18n.svelte.ts`,
`riksarkivet.ts`, `export.ts`, the end-to-end scripts and the example pages.

## New here

| File | What it is |
|---|---|
| `reading/cleaning.ts` | what is taken out of an answer before it is read as blocks. An empty first element and an exact repeat: NVIDIA's rules, as upstream's demo has them. A near repeat, and lines read twice: a port of `serving/drop_repeated_blocks.py`. Characters that the model did not finish, and marks within a block: ra-atr's own |
| `repetition-stop.ts` | closes a block that has begun to repeat itself: a port of `logitsprocs/repetition_stop.py`. Its `Marks` also name the tokens that a table is written with, those that part its cells and its rows among them, for `draft.ts` |
| `made-graphs.ts` | fetches the graphs of this site that belong to a published one: the decoder with more outputs, its drafter, and the vision encoder in steps |
| `encoder.ts` | the vision encoder in steps: how a page is cut into pieces for a card, and where the weights are meanwhile |
| `weights.ts` | a file of weights as the runtime wants it, read a part at a time, also in single precision |
| `waiting.ts` | waits for the graphics card, also in a browser that tells late that it is done |
| `highest.ts` | the highest scores of a row, as that graph gives them |
| `others.ts` | what else a word may be that the model was unsure of: it writes on from a token's runner-up to the end of the word, once the page is read |
| `prepare.ts` | a picture made ready for the model: decoded, scaled, cut into patches. `decodeImage` and `scaleToSide` are upstream's, from its `reader.worker.ts` |
| `ahead.ts` | has that done for the next page in a worker of its own (`src/worker-prepare.ts`) |
| `pack-files.ts` | where a model's files come from and are kept: the browser's private file system, or the app's own folder in the desktop window on Linux |
| `pieces.ts` | the pieces of the tokenizer, for `reading/words.ts` |
| `reading/words.ts` | the words of a reading: how sure the model was of each, and about where it stands |
| `reading/words.fixture.json` | two made-up pages, and what the Python file below gives for them |

The ports of `drop_repeated_blocks.py` and `repetition_stop.py` are from the model's own public repository,
`Gabriel/diffu-nemotron-parse-htr` at `a9ad658253f58c2481d99468073a2e0e8f071ccc`, OpenMDW-1.1
(`frontend/app/static/licences/OpenMDW-1.1.txt`). How a table is asked
for in `draft.ts`, by putting in the tokens that it begins with, is after `logitsprocs/table_insert.py` of the same
repository at `6a11184f9dfc10cc88c37bb61f7e4c393a9b1aa0`.

### Word positions

Upstream's demo has none. The method is in two parts. Both are published in the model's own repository
`Gabriel/diffu-nemotron-parse-htr`, OpenMDW-1.1:

- **Which attention tells where a token stands**: decoder layers 7 to 9, the largest share among the heads, the mean
  over the layers: `serving/plugins/reader_word_positions.py`, at `6a11184f9dfc10cc88c37bb61f7e4c393a9b1aa0`.
  `tools/reader-decoder/add_outputs.py` and `tools/original-reader/graphs.py` give the decoder graphs an output with
  those shares. A server that runs the plug-in says the same (`reading/served-looks.ts`).
- **How the cells become places of words**: `serving/word_boxes.py`, since
  `2a74cdfecf5cea8deb40adef8eaf371c8bb35844`. `reading/words.ts` is a port of its first half,
  with its numbers. Its second half, which moves a box over the ink beside it, is not here:
  `packages/reading/src/word-places/` lays a whole line's words on its ink instead.

Two things differ from the Python file on purpose: a word's block and line are those that the app shows (repeats taken out, a
table's row as one line), and tokens that do not fit the answer give no words rather than an error.

## Tests

`ahead.test.ts`, `download.test.ts`, `encoder.test.ts`, `highest.test.ts`, `made-graphs.test.ts`, `others.test.ts`, `pack-files.test.ts`,
`repetition-stop.test.ts`, `runner-looks.test.ts`, `waiting.test.ts`, `weights.test.ts` and those in `reading/` are
ra-atr's own, and so are all of `half.test.ts` (upstream's checks against a weight file on its author's machine) and the
tests of `draft.test.ts` that stand between its comment "ra-atr's own" and the last two. `gpu-kind.test.ts`,
`selfcheck.test.ts`, `speed.test.ts` and the rest of `draft.test.ts` are
upstream's `demo/test/<name>`, moved from `bun test` to vitest (the import of the test functions, the paths). In
`selfcheck.test.ts` the probe graph run on `onnxruntime-node` is left out: ra-atr does not install that package.

## Taking a newer upstream

Copy the unchanged files again, put the marked changes back into the changed ones, compare `types.ts`,
`reader.worker.ts` and `reader.svelte.ts` with upstream's by hand, update the commit above, and move the pinned model
revision together with the packs table in `types.ts` (it hard-codes file sizes). With a new model revision, set it in
`tools/reader-decoder/add_outputs.py`, `tools/original-reader/graphs.py` and `tools/reader-encoder/cut.py` too and run
them with `--check`: a graph of this site is only used with the published graph it was made from.
