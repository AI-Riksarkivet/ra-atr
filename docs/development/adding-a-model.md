# Adding a Model

What it takes depends on what the model reads and where it is to run.

``` mermaid
flowchart LR
  where([Where is it<br>to run?]) -->|on a server| what([What does<br>it read?])
  where -->|in the browser| kind([What does<br>it read?])
  what -->|a whole page| api[Connect the server]
  what -->|lines| protocol[Write a server that speaks<br>the model protocol]
  kind -->|a line at a time| line[Convert it, and enter it<br>in one file]
  kind -->|a whole page| page[A larger piece of work]
```

| The model | Runs | What you do |
|---|---|---|
| A page reader trained from Swemotron-HTR or Nemotron | Behind vLLM | [Connect the server](../getting-started/server.md). ra-atr needs no change |
| Any other model that reads pictures | Behind vLLM, llama.cpp or Ollama | [Connect the server](../getting-started/other-models.md) and find the prompt that suits it. To make that prompt the usual one: [below](#a-page-reader-on-a-server) |
| Several that work together, such as a line detector with a line reader | On a server of yours | Write a server that speaks the [model protocol](../getting-started/server.md#other-kinds-of-server). ra-atr needs no change |
| A line reader of the TrOCR kind | In the browser, on the processor | Convert it and enter it in one file: [below](#a-line-reader-in-the-browser) |
| A page reader | In the browser, on the graphics card | A larger piece of work: [below](#a-page-reader-in-the-browser) |

Begin on a server if you can. There you see how well the model reads in ra-atr before anything is converted.

## What a model has to bring

- **A job that it does better than those that are here**, with numbers: the share of characters that it gets wrong, for it
  and for one of ours, on the same pages. For Swedish handwriting there are 757 public lines from 1654 to 1899,
  [`Riksarkivet/eval_htr_out_of_domain_lines`](https://huggingface.co/datasets/Riksarkivet/eval_htr_out_of_domain_lines). On
  these, Swedish Lion 2024 gets 11.4 % of the characters wrong, and Swedish Lion 2026 5.7 %. Say so if the model may have
  been trained on them.
- **A licence** under which others may use it, and we may pass on the converted files.
- **What it needs:** the size of its download, how much memory it takes, and how long a page takes. A person sees this before
  they download it.

## A page reader on a server

A model behind OpenAI's API can be used without any code: ra-atr asks it in general words, and a person can
[change them](../getting-started/other-models.md#change-the-prompt). If a prompt has proven itself, make it the usual one, so
that nobody else has to look for it.

**The prompt** is an entry in `KNOWN` in `frontend/packages/reading/src/manners.ts`, found by the model's name:

``` ts
{ name: /glm-ocr/, words: WORDS, tableWords: 'Table Recognition:' }, // (1)!
```

1.  `words` is what it is asked for a page, and an empty text gives it the picture alone. `tableWords` is for a region that is
    to be read as a table. `side` is the longest side of the picture, if 2,048 pixels are too many. `always` holds what every
    request needs, such as `skip_special_tokens: false` for a model that marks its regions with special tokens.

**The answer** needs nothing if it is Markdown, HTML, DocTags or a form that ra-atr knows already. If text shows up with
signs in it, or everything as one paragraph, it is a new one:

1. Save a few whole answers as they come from the server, of a page with a table among them. Do not go by the model's page:
   for one model it shows another form than the model writes.
2. Teach `headed.ts` the header that its blocks begin with, or `classes.ts` its names for their kinds.
3. Add an answer to `answer.test.ts`. The tests there also cut it short after every character, since a page is shown while it
   is written: a block that has ended must not change any more.

## A line reader in the browser

The app finds the regions and lines of a page with two models that all line readers share. Yours gets the picture of one line
at a time, stretched to the size that it was made for.

### 1. Convert it

`tools/export-trocr/export_trocr.py` takes a model of the kind `VisionEncoderDecoderModel` with a TrOCR decoder, from the
Hugging Face Hub or a folder, and writes its files for the browser. Give it a few pictures of lines:

``` bash
uv run tools/export-trocr/export_trocr.py Kansallisarkisto/multicentury-htr-model out/ \
  --check line1.png line2.png
```

With `--check` it reads each line both with PyTorch and with the converted files, and fails unless they write the same. It
also prints how large each file is, and the size of a line's picture. You need both in the next step. It needs no graphics
card.

A model that writes in pieces of words needs a tokenizer like RoBERTa's (byte-level BPE), and one that writes character by
character needs ByT5's. The tool refuses others before it begins.

### 2. Enter it

Put the three files into `frontend/app/static/models/<name>/`, which git ignores. Then add the model to
`frontend/app/src/lib/model-config.ts`: its id to `ModelProfileId`, and an entry to `MODEL_PROFILES`.

``` ts
multicentury: {
	id: 'multicentury',
	name: { en: 'Multicentury', sv: 'Multicentury' },
	kind: 'handwriting', // (1)!
	description: {
		en: 'Reads line by line, also Finnish, from the 16th to the 20th century.',
		sv: 'Läser rad för rad, även finska, från 1500- till 1900-talet.',
	},
	repo: 'Kansallisarkisto/multicentury-htr-model', // (2)!
	licence: 'Apache-2.0', // (4)!
	reader: 'trocr',
	baseUrl: 'http://localhost:5173/models/multicentury', // (3)!
	lineImage: { width: 1024, height: 192 }, // (5)!
	processor: { memory: 4, minutes: 5 }, // (6)!
	modelSizes: { ...FINDER_SIZES, encoder: 1317, decoder: 914, tokenizer: 3 }, // (7)!
},
```

1.  The pages that it is for: `handwriting`, `print` or `medieval`. "Read with" lists it with the other models for them.
2.  The original model on Hugging Face. **About the model** leads there.
3.  The folder with its files. Until they are published, the development server has them.
4.  The licence on its page: the person who chooses the model sees it. One that is not in `Licence` yet is added there.
5.  The size that the tool printed. With `trim` you can leave out a share of the line's box above and below, if you have
    measured that it helps.
6.  What it takes on the processor: gigabytes of memory, and minutes for a page of 32 lines on four cores. By this "Read
    with" tells people whether their computer can run it, so [measure it](#4-measure-what-it-needs).
7.  What each file weighs, in megabytes as the tool prints them. `FINDER_SIZES` are the two shared ones.

Every text is needed in English and in Swedish. That is all the code it takes.

### 3. Try it

``` bash
cd frontend/app && bun run dev
```

Choose the model under "Read with" and read a page.

If it says "The download was cut off", ra-atr was started with `vite dev`. `bun run dev` and `make dev` first copy the
files of the ONNX Runtime to where the app looks for them.

One test fails for now, on purpose: "has its files where every visitor can fetch them".

### 4. Measure what it needs

Read a page of about 32 lines in a browser that is held to four cores, while nothing else runs. On Linux `lscpu -e` lists
the threads of each core. Give `taskset` both threads of four of them, which on a processor with 32 cores can be:

``` bash
taskset -c 0-3,32-35 google-chrome --user-data-dir=/tmp/measure http://localhost:5173
```

- **Minutes:** the log says how long the page took (the question mark at the top right, then **Log** and **Everything**).
- **Memory:** Chrome's task manager (++shift+esc++) shows what the tab takes while it reads.

### 5. Publish the files

Upload them to a repository on Hugging Face, with a model card that names the original model, its licence and how the files
were made:

``` bash
hf upload <you>/<name>-onnx out/ .
```

Enter that address as `baseUrl`, with the commit in it: `https://huggingface.co/<you>/<name>-onnx/resolve/<commit>`. A browser
keeps the files under their address and never asks again. New files under an old address would not reach those who have the
old ones. When a model gets new files, put the addresses of the old ones into `FORMER_FILES`: the app then removes them from
the browsers that have them.

### 6. Write it down

Add the model to the tables in [Configuration](../getting-started/configuration.md#model-configuration), with its licence,
and to those in [Choose What Reads](../guide/models.md). Then run `make quality test`.

### What the files are

If you convert a model with something else, these are what the app expects. All numbers are 32-bit floats, and token ids are
64-bit integers.

- **`encoder.onnx`** takes `pixel_values` `[1, 3, height, width]`, each colour from −1 to 1. For each layer `i` of the decoder
  it gives `cross.<i>.key` and `cross.<i>.value` `[1, heads, patches + 1, head size]`: the line as that layer looks at it.
- **`decoder.onnx`** takes `input_ids` `[1, n]`, `past.<i>.key` and `past.<i>.value`, and what the encoder gave. It gives
  `logits` `[1, n, vocabulary]`, `present.<i>.key` and `present.<i>.value`.
- **`tokenizer.json`** is the tokenizer's own file, or for a character model the small one that the tool writes
  (`"type": "byt5"`).

The app starts with an empty `past`, gives the decoder one token at a time, and hands `present` back as `past`. It always
takes the likeliest token, at most 256 of them. For word pieces it never writes the same three in a row twice. How it does
this is in `frontend/app/src/lib/trocr.ts`.

A decoder that asks for `encoder_hidden_states` works too, and so does one without `past`. They work out the same things
again for every token, which takes them several times as long.

## MiniCPM-OCR

MiniCPM-OCR also reads line by line, but is a small language model and runs on the graphics card, in a worker of its own
(`frontend/app/src/worker-transcribe-minicpm.ts`). Each line is cut out along its outline, with white around it, as the
model was trained.

Its `baseUrl` holds a *pack* instead of the three files above:

| File | What it is |
|---|---|
| `config.json` | The prompt around the picture, the tokens that end a reading, the names of the files, and which steps stay on the processor |
| `vision_encoder.onnx`, `.onnx_data` | From the picture of a line to the rows that stand for it in the prompt (889 MB) |
| `decoder_model_merged.onnx`, `.onnx_data` | The language model, with weights in 8 bits (850 MB) |
| `embed_tokens.bin` | The table of tokens in half precision, in which the worker looks up rows by itself (508 MB) |
| `tokenizer.json` | The model's own tokenizer (20 MB) |

`tools/export-minicpm/export_minicpm.py` makes the pack:

``` bash
uv run tools/export-minicpm/export_minicpm.py out/ --check line1.jpg line2.jpg
```

It takes the published browser graph of Qwen3.5-0.8B, which has the shape of MiniCPM-OCR's language model, checks how that
graph stores each weight, and puts the fine-tuned weights in the same way. The half that sees is exported from PyTorch.
`--check` fails unless the graphs in full precision write what PyTorch writes. The tool downloads about 10 GB and needs no
graphics card. `--fixtures frontend/app/src/lib` makes the fixtures of the app's tests anew.

On 64 lines of the public set above, in Chromium on WebGPU, the pack got as many characters wrong as the export in full
precision (6.29 %), and wrote 54 lines the same token for token. Weights in 4 bits would save 360 MB and cost 0.4 points.

Two things are there for speed, and `config.json` and the tool say why. The loops of the model's linear attention stay on the
processor, since the prompt took 40 seconds on the graphics card. And the decoder scores only the last token.

## A page reader in the browser

A page reader runs on the graphics card of whoever visits. It has to be small and fast enough there, and some drivers
compute it wrongly, which the app has to notice. These are the pieces that the two we have are made of:

| Piece | Where |
|---|---|
| Name and repository, also for servers | `PAGE_READERS` in `frontend/packages/reading/src/page-readers.ts` |
| Files at a pinned revision, and the rules it is decoded with | `PAGE_MODELS` in `frontend/app/src/lib/reader-config.ts` |
| Its variants (*packs*), with the size of every file | `PACKS` in `frontend/app/src/lib/reader/types.ts` |
| Small graphs without weights, which belong to that revision | `frontend/app/static/decoders`, `frontend/app/static/encoders`, `frontend/app/static/nemotron-parse` |
| Small graphs with known results, by which a graphics card is checked | `frontend/app/static/selfcheck` |
| What "Read with" says of it | `frontend/app/src/lib/engine/engines.ts` |

How they work together is in [The page readers](../architecture/readers.md#the-page-readers), and where the code comes from
in `frontend/app/src/lib/reader/PROVENANCE.md`.

### When the model gets a new version

The page downloads the weights from the model's own repository, at a pinned revision. To move to a newer one:

1. Name it in `frontend/app/src/lib/reader-config.ts` and in the three tools below.
2. Run the tools, and commit what they write. They make this site's small graphs out of the published ones.
3. Name it in `THIRD_PARTY.md`.
4. Read a few pages of which you know the text, and compare.

| New revision of | Run |
|---|---|
| Swemotron-HTR | `uv run tools/reader-decoder/add_outputs.py frontend/app/static/decoders --check`, then the next two |
| Swemotron-HTR or Nemotron | `uv run tools/original-reader/graphs.py frontend/app/static/nemotron-parse --check`, then the next one |
| The same | `uv run tools/reader-encoder/cut.py frontend/app/static/encoders --check` |

!!! warning "A step that is left out fails without a word"

    A graph is found by the hash of the published one. If that has changed and the tools were not run, the page takes the
    published graph and says nothing. It then cannot tell where a word stands, and a slow graphics card stops for a whole
    page's picture.

For the networks that cut openings and turn pages, the revision is in `frontend/packages/reading/src/finder.ts`, and
`uv run tools/page-prep/graphs.py` with a copy of their repository writes the graphs. The one that tells empty
pages has its weights in its graph, and its training program lies [elsewhere](../architecture/provenance.md#empty-pages).
