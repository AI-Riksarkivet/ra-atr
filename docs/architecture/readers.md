# The Models That Read

How a picture becomes text, for whoever works on the code. [Configuration](../getting-started/configuration.md#model-configuration)
lists the models with their sizes and licences, and [Adding a Model](../development/adding-a-model.md) says how another one
gets in.

Paths are in `frontend/app/src/lib`, unless they begin with a package's name.

## From a scan to its pages

The page readers were trained on single upright pages. An opening that is read whole comes out worse than its two pages
read one after the other. So three small networks look at every scan first (`pagesOn` in `@ra-atr/reading`, run by
`worker-page-finder.ts`): which pages it shows and where the fold is, which way up they stand, whether it is a cover or
a film card, and whether anything is written on them. A cover and an empty page are marked, and left out when their volume
is read.

The file is not changed. A page knows which part of which scan it is, and which way it is turned (`part.ts` in
`@ra-atr/document`). The scans of a folder are looked at in the background as soon as it is open (`scans/scans.svelte.ts`).
Of an archive volume, whose pictures have to be fetched, only those that come into view or are about to be read. What a
person arranged by hand stays, and a scan that has been read is not rearranged without being asked.

According to the networks' author the cut is right on 95.5 % of 9,084 hard scans of volumes that they had not seen, and of
4,917 pages 7 were turned wrongly. `tools/page-prep/graphs.py` writes their graphs.

Whether a page is empty is told by a network of our own (178 KB with its weights, about a
millisecond a page). It was tried on 34,000 pages of 702 volumes that it had not seen, against what a page reader had found
there. It names 69 % of the empty pages; the others are read as before. Of the 31,202 written pages it took two for empty,
each with a faint date and nothing else. That is the side it is meant to err on, so its limit is strict (`EMPTY_BELOW` in
`finding.ts`).

## The page readers

```
Page → vision encoder → decoder with drafter → regions (rectangle, kind, text)
```

One model takes the whole picture and writes the text in reading order: for each region a rectangle, a kind (Text, Title,
Table …) and its text. **Swemotron-HTR** for handwriting and **Nemotron** for print are the same network with other
weights: the first was trained from the second.

| Where | What it does |
|---|---|
| `reader-config.ts` | The models, their pinned revisions, and what each is decoded with |
| `reader-state.svelte.ts` | Loads a model, makes a page ready, reads pages and regions until it is told to stop |
| `reader/` | The model in the browser: the worker, decoding, downloads and the self-check. Much of it is ported from the model author's demo: read `PROVENANCE.md` there before you change a line |
| `answer.ts` in `@ra-atr/reading` | Takes an answer apart into regions, from a model in the browser and from a server alike |
| `text.ts` in `@ra-atr/reading` | A region's text line by line, without the signs that the model writes to mark it. Tables in LaTeX, HTML, OTSL or Markdown become rows and cells (`tables.ts`) |
| `reader-document.ts` | Puts regions on the page. One that has ended is not written again, so what takes an answer apart must not change its mind about one |

### Packs and the self-check

Swemotron-HTR is published as several *packs*, the same weights in different number formats. On load the worker computes
small graphs with known results on the person's graphics card (`static/selfcheck/`), because some drivers compute this
model's attention wrongly. It then takes the fastest pack that came out right. A pack that did not is never read with. Without
a usable card it takes the pack for the processor, and the app asks before it does. Nemotron has one pack, and needs a card
that passes for it.

On the processor the reader runs in WebAssembly, whose memory ends at 4 GB. A full-size page does not fit the vision encoder
there, so `reader-size.ts` scales it down, and the page says at which size it was read.

- **Downloads** go to the browser's origin private file system, in parallel ranges. One that breaks off goes on where it
  ended: while a file is arriving, a record of how much of each range is there stands behind its own bytes, and is written
  after they are on the disk. It is taken up only for the same address, size and version, and a server that names no version
  gives the file from its beginning. The name of a kept file holds a hash of its address, which has the revision in it. So
  files of another revision do not count as here, and the app asks before it downloads the new ones.
- **The large files are never in memory as a whole.** The runtime is handed something that looks like the file, and reads a
  part of it when that is asked for (`weights.ts`). Without that the desktop app on Linux took more than the 8 GB at which
  WebKit ends a page.
- **Most weights are stored in half precision and computed in single.** The published graphs widen them with nodes of their
  own, and the runtime then holds both. The graphs in `static/decoders/` ask for a second file instead, which does not
  exist: the page makes each part of it when it is asked for.

### The page in steps

Before the first word is written, the picture goes through the vision encoder: 27 blocks of one form, over some 10,000 tokens
for a full page. As one graph, that keeps a slow card busy for a minute, and hardly anything else is drawn meanwhile. So
`tools/reader-encoder/cut.py` cuts the graph into four small ones (`static/encoders/`), and `reader/encoder.ts` decides how
they are used:

- **The card is tried once**, with a small blank page, and from that the app knows about how long a picture will take
  (`reader/speed.ts`). If it would be more than 20 seconds, the page is made smaller first, to 1,536 pixels on its longer
  side.
- **On a slow card each block is computed in pieces** of about 60 milliseconds, and the page waits for each before it sends
  the next. In between the card can draw. The result is the same to the last bit; where it is not, nothing is cut on this
  card. The decoder's first step is given in pieces as well.
- **The weights of all blocks stay on the card** if it has room for them. Otherwise one block's are there at a time, and the
  next one's are read from the disk meanwhile.
- **The published graph is still there**, for when the steps cannot be fetched or fail on this card.

| Swemotron-HTR on an RTX PRO 6000 | In steps | As on a slow card |
|---|---|---|
| A letter of 231 tokens | 3.6 s | 16 s |
| Memory of the browser and the card together, at most | 6.5 GB | 4.7 GB |

For how long the screen stood still at most is noted in the log, if it was half a second or more
(`engine/standstill.ts`). So a report from a slow computer tells whether the pieces were small enough.

### Decoding

- **Always the likeliest token**, under the rules that each model's authors publish with it. Swemotron-HTR may not write ten
  tokens in the same order twice, Nemotron pays a penalty for repeating itself. Both have to close a region in which the same
  few tokens come more than ten times in a row (`repetition-stop.ts`).
- **In the rows of a table the first rule holds for twenty tokens**, for Swemotron-HTR (`Chooser` in `draft.ts`). A column of
  numbers repeats itself, and a model that may not write what stands there writes something else.
- **A row of a table ends at 100 cells** (`MOST_CELLS` in `@ra-atr/reading`). In a wide and sparse table the model loses count
  and would go on until its limit. At the second such row the reading ends.
- **A drafter**, a small second model, proposes 16 tokens at a time, and the reader checks them in one step. The text is the
  same as without it, and is written 1.4 to 4.3 times as fast. Where a card computes the reader right but not the drafter, the
  page is read without.
- **The tokens are chosen on the graphics card.** All scores of a step are five megabytes, so the decoder's graphs also give
  the 16 highest of each row (`highest.ts`). `tools/reader-decoder/add_outputs.py` writes these graphs.
- **On the processor each step's cache is given back at once** (`free` in `runner.ts`). It is about 100 MB, and a browser that
  collects it by itself lets several GB of them lie.
- **What was written twice is left out** (`cleaning.ts` in `@ra-atr/reading`): a region that repeats an earlier one, and lines
  copied from one that it overlaps.

### A page that was not read in full

Swemotron-HTR now and then leaves out a part of a page and is sure of the rest: neither the end of its answer nor its
certainty shows it. The picture does. `skipped.ts` looks for rows with as many strokes as those of the words that were read,
but with no word on them. It is done in a worker (`worker-passed-over.ts`).

If they make up a twentieth of the page's height, the page is read once more at three quarters of its size
(`reader/again.ts`). That answer is taken if the model is about as sure of it, and it has six tenths of the first one's
words and at least five more. The rule and its limits come from preparing Riksarkivet's scans, where few pages in a hundred
were read again and most of those gained nothing. So a mere warning would mostly be false, and the page says something only
when words came of it. Reading every page at the smaller size would not do: it makes more mistakes.

A part that stands beside text that was read, such as a note in the margin, is not found in this way: its rows have words.
Shown the page again, the model mostly leaves out the same. So `beside.ts` gathers the strokes on which no word stands to
lines and passages, and counts them in letters of the page's own size. A passage of 45 letters or more is read alone, at its
place on an otherwise empty sheet of the page's size: as a small picture the model is less sure of it, and often writes its
lines twice. `put-in.ts` puts the new lines into the answer: those that stand where no word of the page does, if together they
have at least 30 letters that the text has nothing like. Pages with a table are left out. The strip of a leaf that lies under
the page and sticks out beside it is left out too: it has a picture of its own.

This rule too comes from preparing Riksarkivet's scans. There it marked 61 % of the pages that lacked 60 letters or more, 90 %
of those that lacked 200, and 3.5 % of all others. On 287 pages the version here says of 284 the same as the one it was
written after. It takes about a tenth of a second a page, and each passage as long as a reading.

It was tried on 84 pages where a passage had been put in when the archive's scans were read. The model as it is now has the
passage at once on 45 of them. On 23 of the others words were put in, from 8 to 229, and on 16 none were. On 20 of the 23
the lines came in one or two places. In a crowded ledger with two columns they were mixed with those of the other column.

What a person has changed on the page since the first answer is never written over: then that answer stays.

A page that was made smaller for a slow card or the processor has been shown so already, and is not read again.

### How the text appears

A step brings up to 17 tokens, and a server sends what it has a few times a second. Shown as they come, the pieces would make
the text jump. So the letters flow (`flow.ts`), as fast as the pieces come on the average, and never more than a second behind.
The list glides along with the line that is written (`ui/along.ts`), until a person moves it. The page is lit up where the
model looks. Whoever has asked their computer for less motion gets the pieces as they come.

### A region read as a table

Swemotron-HTR is trained on running text, and writes 4 of 10 handwritten tables as plain lines. Its authors read tables with a
model of their own, which is not published. What the app has instead is a word from the person: a region can be **read as a
table**. The model is then given the beginning of its answer, a corner and `\begin{tabular`, and writes the rest itself. In the
browser `Chooser` puts in those tokens (`asTable`), and a server gets them as the beginning of the answer.

On 233 handwritten pages with 244 tables this brought the score for cells beside their right neighbour (F1) from 0 to 60 %, for
the tables that had been written as lines. Where the first reading had found the table, reading it alone brought nothing.
Tables of eight and more columns stay poor either way, at about 30 %.

### Other models

A server may have [a model of other makers](../getting-started/other-models.md). Two things differ from one to the next.

**How it is asked** goes by its name (`manners.ts` in `@ra-atr/reading`): its makers' own words where the app knows them, else
a general prompt. A person can write another, which is kept for that model (`engine/remembered.ts`) and with each text that
comes of it.

**How it answers** is recognised from the answer itself, never from the name:

| The answer | Is taken apart by |
|---|---|
| Regions between two corners with a class, as Swemotron-HTR and Nemotron write them | `dialect.ts` |
| Regions with a header that says what they are and where: special tokens, DocTags, HTML with `data-bbox` | `headed.ts` |
| An object in JSON for each region: what dots.ocr writes, and the app's own form | `json.ts` |
| Text or Markdown, without places | `plain.ts` |

- **The app's own form** is for models that it does not know (`regions.ts`). They give the text alone, unless a person asks for
  regions. Then the words behind the prompt describe the form, and `response_format` has it as a JSON schema. The answer is read
  sign by sign as it comes, so one that breaks off keeps the regions that it had.
- **A model of ours under a name that says nothing** is found out by asking: Swemotron-HTR and Nemotron answer an empty
  picture with a corner.
- **An answer that repeats itself** is ended by the app (`hasRunAwayOnPage` in `loops.ts`).
- **So is one that goes on with the same few words** in ever another order, as our page readers may do with nothing to read:
  fewer than 19 different ones among the last 120, outside a table (`hasLostTheText`). It goes for the reader in this browser
  too. What was written before is kept, and the page says that it is incomplete.

### What a person sees of the regions

- Every reading is recorded on the page (`reads`): the whole page, or a region that a person drew, which is cut out and read as
  a page of its own.
- **A small region is laid on a blank sheet** of a page's shape (`sheetRound` in `reader-size.ts`). The page readers know whole
  pages only, and often write a line twice that fills their picture. Other models, and tables, get the region alone.
- **The reader in this browser gets some of the page round a region** (`withSome`), two or three lines and a word. A line that
  the frame cuts through is only half letters to it, and after a few lines alone it may write on where nothing stands. What it
  reads beside the frame is left out again by where its words stand (`inside.ts` in `@ra-atr/reading`, `leaveOut` in
  `reader-document.ts`), but for the lines that a person has changed by then. Where the words have no place, the region goes
  alone, as it does to a server.
- **A region that a person drew has two rectangles**: the frame, and the box that the model drew round the text in it. The page
  shows the box. Read again it is in the frame, because a box can leave out what the model passed over.
- **A region replaces the lines that stand in it** (`engine/regions.ts`). Where no word has a place, as from some servers, the
  region goes as a whole, and the person is asked first.
- **A model that does not say where it reads** gives a region without a rectangle, and the page says so.
- **A note in the margin is told by where it stands** (`marginNotes` in `margin.ts` of `@ra-atr/document`), without a model,
  once a reading has ended and whichever engine read. It is text that is narrow and short beside a broad column, has nothing
  at its other side, and has words in it. Everything is measured against the page, not the scan. Where the rule cannot be
  sure, it says nothing: beside a table, with two columns, and on a page wider than high that is not half of an opening. Only
  regions that were read just now are looked at, and never one whose kind a person has said. A page reader's order stays; where
  the order comes from the places alone (`readingOrder`), the note goes before the paragraph that it stands beside.
- **Lines of a note that Swemotron-HTR wrote in between those of the text are taken out** (`notesApart` in `notes-apart.ts`),
  by where their words stand beside the column of the long lines. The note comes before the paragraph that begins there, or
  after the one it was added to, and the region becomes two at that place. The rule is that of the model's authors. It was
  made for running text, so three more limits keep it from others: figures are at most 3 % of the letters, the notes at most
  a quarter of the lines, and a note has at least eight letters. Of 393 pages with columns of figures, one was changed.
- A reading that hits the length limit or breaks off is marked incomplete, and one that a person stopped is marked stopped.

## The line models

```
Page → regions (RTMDet) and lines (YOLO) → lines in their regions → text of each line (TrOCR or MiniCPM-OCR)
```

The region model often gives a page's whole text and some of its paragraphs once more. A region that lies mostly inside a larger
one is taken into it (`rtmdet.ts`), so that no line is read twice. It also passes regions over, sometimes all of a page. So the
lines are looked for on the whole page and not in the regions: each goes to the region that most of it lies in, which grows to
hold it, and lines outside all of them make regions of their own (`lines-in-regions.ts`). In a region that a person draws the
lines are looked for in that part alone. Where a region holds several columns, they are read one after the other.

`worker-state.svelte.ts` runs them, in workers or on this project's GPU server. The models are the profiles in
`model-config.ts`.

- **The runtime takes the weights from the file one by one** (`weights-apart.ts`). Handed the whole file, it holds it up to
  three times while it starts, and WebAssembly has 4 GB at most: Tridis, whose two files are 2.3 GB, failed at every second
  start.
- **The Swedish Lion models are shown a line without the outer eighth of its box** above and below (`trim` in
  `model-config.ts`): what stands there is mostly of the lines beside it. On pages from archives that they had not learnt
  from, both wrote about an eighth fewer characters wrong.
- **Files are kept in parts of 32 MB** (`model-cache.ts`), so that a download that breaks off goes on where it stopped.
- **Pictures are scaled as Pillow does it** (`preprocessing.ts`), because the models were trained on pictures scaled so. A canvas
  scales more coarsely: on 757 test lines 13.3 % of the characters were wrong with it, against 11.4 %.
- **A line that runs away is cut** (`loops.ts` in `@ra-atr/reading`): a row of dots to a sum makes MiniCPM-OCR write the same on
  and on. Only a text that did not end by itself is cut, to one copy of what it repeats.

## Where a word stands

The interface can show any word on the page, whichever model read it. Two things say where that is:

- **Where the model looked.** The decoder's own attention is read out: for every token, how it was spread over the page. The
  graphs in `static/decoders/` have an output for it (`row_shares`), and `words.ts` in `@ra-atr/reading` turns it into a box for
  every word. A server gives the same if it has the [plug-in for it](../getting-started/server.md#show-where-each-word-is).
  The pack for the processor has no such output.
- **Where the ink is.** The words are laid on the page's ink (`@ra-atr/reading/src/word-places/`): where the lines run, where the
  white between the words is, and then the cheapest way to cut a line's ink into the words that its text says there are. Print
  needs its rows and columns found first (`rows.ts`, `divide.ts`, `table.ts`), as Nemotron writes a paragraph as one line. A
  worker does it when a page is read or opened, in 0.3 to 2 seconds.

No model has looked for a line that a person has written because it was missing. What is known of it is the room that the lines
beside it leave free (`roomFor` in `@ra-atr/document`). It is laid on the first row of writing in that room, so that several
missing lines can be written one after the other. On the eight example pages, each line was taken out and written again by
itself: 94 % of the words came back to where they had stood. Most of the others are squeezed in between two lines, or share
their row with another line.

On four sets of pages, 95 to 99 % of the words landed in the right line, and the middle of 94 to 97 % in the right word. It does
worst where text does not run in rows, as on a chart, and in headings over several columns. These places are **estimates**, so
only a PDF has them, for its search.

## Names in the text

The suggestions for tags come from a GLiNER2.5 of 125 MB with 4-bit weights, run by `worker-tagger.ts` on the graphics card, or
on the processor where there is none or where the card is a part of it. What it was trained on, and how well it does, stands
with [the model](https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx). It is asked for kinds by their names, so it
also looks for a kind that a person has made. For each stretch of up to 24 words it says how sure it is of each kind.

It also says of each place between two words how likely a name begins or ends there. Only what lies between the 32 likeliest
beginnings and the 32 likeliest ends is suggested (`likeliest` in `tagger.ts`). It was trained to judge no other stretches.
Asked of all of them, the model before today's took whole phrases for names in a letter of 1613: 59 suggestions on that
page in place of 43.

On a graphics card, each piece of text is filled up to the same size. WebGPU then prepares its programs once, and not anew for
each length: a page of 410 words took 0.6 seconds in place of 1.7 (NVIDIA Blackwell, 29 December 2026). On four threads of a
processor it took about 4.4 seconds.

`tagger.ts` in `@ra-atr/reading` cuts the lines into words and the words into pieces, joins a word that a line's end divides,
and makes whole words of the answer. It cuts by itself, because the package for tokenizers does not know this model's
rules, and because it has to know which word each piece is of. A word has one tag at most: where a place or a date ends a
person's name, the name stops before it.

`tagger/suggestions.svelte.ts` holds the suggestions, and takes a volume's from the browser's storage when that is opened. They
have a store of their own there, so no file can have them. One is gone as soon as its line says something else or a word of it
is tagged. The model leaves the memory after a minute without work.

## What a picture shows

`worker-picture-kinds.ts` tells seals, stamps, photographs, maps and drawings apart, on the processor: the image half of SigLIP 2
with a small classifier on top, in one file of 95 MB. It is given the picture twice, squeezed into a square and in its own
shape (`picture-kinds.ts` in `@ra-atr/reading`). A kind is suggested from a likelihood of 0.901 on. That bar was set on other
pictures than those it was tried on, and how it did stands with
[the model](https://huggingface.co/Gabriel/picture-kinds-onnx).

`workspace/picture-suggestions.svelte.ts` holds the suggestions. They are not saved: to look again takes a fraction of a second
for each picture. The worker ends with its work, and its memory is free again.

## Which pictures are alike

`worker-picture-meaning.ts` makes a row of 768 numbers of each picture, with EmbeddingGemma 2 in 4 bits. Two pictures are as like
each other as their rows point the same way. `workspace/picture-likeness.svelte.ts` sorts a volume's pictures by that, and keeps
the rows in the browser, beside those of the search by meaning.

A picture is given to the model in its own shape, cut into at most 70 pieces (`picture-meaning.ts` in `@ra-atr/reading`). The model
takes up to 1,120, and 280 if nothing is said. We compared on 1,885 pictures from archives and books, by how many of the five
nearest were of the same kind:

| Model | Same kind |
|---|---|
| SigLIP 2, image half in 8 bits | 82 % |
| EmbeddingGemma 2, 280 pieces | 89 % |
| EmbeddingGemma 2, 70 pieces | 88 % |
| The same in 4 bits, as the app has it | 87 % |

It takes 0.6 GB of a graphics card and a fifth of a second a picture there. On the processor it takes some four seconds with four threads. A card that is a part
of the processor is not used, and one that fails hands over to the processor.

Words have rows among those of the pictures, so the same model finds pictures by what is written. It is asked
`task: search result | query: a ship`, as it was taught to be (`questionOf`). Its tokenizer, 32 MB, is fetched only then. We asked
for each of the eight kinds of those 1,885 pictures once in each language. So many of the first 20 were of that kind:

| Model | Swedish | English |
|---|---|---|
| SigLIP 2, image half in 8 bits | 49 % | 71 % |
| EmbeddingGemma 2, 280 pieces | 72 % | 92 % |
| EmbeddingGemma 2, 70 pieces | 76 % | 92 % |
| The same in 4 bits, as the app has it | 72 % | 93 % |

Nothing is cut off at the end of the list: how like a picture is to words says which of two fits better, and not whether either does.

A person's own server can do it instead (`engine/picture-server.svelte.ts`, `workspace/served-looker.ts`, and `served-meaning.ts` in
`@ra-atr/reading`). It is asked at `/v1/embeddings`, with one picture in a message, as vLLM takes it. vLLM 0.36 gave the same rows as
the model's own program (likeness 0.997 at least, 1,885 pictures), in 0.1 seconds a picture and 2.9 GB. It sees a picture in 280
pieces, so its rows are kept apart from those of the browser.

## How sure a reading is

A word's certainty is the probability of all its tokens together, and a line's the mean of its words' (`confidence.ts` in
`@ra-atr/reading`). A word below 70 % and a line below 80 % are shown as unsure. How far to trust it was measured, and the
figures are beside these limits in `certainty.ts` in `@ra-atr/document`: Swemotron-HTR is right about as often as it says, Swedish
Lion 2024 less often.

Where the page reader runs on a graphics card, an unsure word also has what else it may be (`others.ts`). The runners-up of
each token are kept while the page is written. A runner-up is only the piece in which another word begins to differ, so
the reader writes on from there to the end of that word, with what it still holds of the page. A plain exchange of the
one piece gives words that do not exist. A word has three others at most, and none that is less likely than 3 %.

What a person has corrected or found right has no certainty any more, in a table cell by cell. The average of a region or a page
leaves it out (`certaintyOver`): with it, the average would say more of their work than of the model.
