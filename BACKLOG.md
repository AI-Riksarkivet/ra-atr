# Backlog

What we intend to add to ra-atr, and why.

- **[Status](#status):** what is being done now, what was finished lately, and what comes after it.
- **[Next](#next):** what is to be done now, in this order.
- **[Not planned](#not-planned):** what has been decided against, and why.
- **[Decisions](#decisions)** that are the owner's. What waits for one names it (`D-…`).
- **[Later](#later):** everything else, by subject. Within each, what helps most comes first.
- **[If somebody asks for it](#if-somebody-asks-for-it):** what few would miss.

To take something on, say so under [Status](#status), with the name of your branch. Remove it in the pull request that
finishes it, and name it there under what was finished lately. What you leave out or find on the way becomes a new
entry, with its reason. The numbers of removed entries are not used again: the next ones are RA-188, RA-241, RA-314 and
RA-443.

## Status

As of 30 December 2026.

**Being done:** nothing. What comes first stands under [Next](#next).

**Finished lately** (26 to 30 December):

- The desktop app is there to download (RA-150), for Windows, macOS and Linux, under the name `se.riksarkivet.ra-atr`. A tag
  builds it, tries it on each system and puts it on GitHub's page of releases. Nobody's certificate is on it yet.
- **Volumes** and **Search** always stand at the top left. Whoever goes to the search from a page gets back to it with one press.
- The desktop app keeps two files apart that are saved to one place at the same time, and leaves nothing half written when it is
  closed in the middle of a save.
- What was searched for, filtered and sorted is still there when a page is loaded again. **Back to results** stands only
  where the search has led, and a page that was found can be opened in a tab of its own.
- The models that read line by line read no line twice any more. The one that finds the regions often gives a page's whole
  text, and some of its paragraphs once more.
- Pages and lines can be sorted (RA-115): the gallery by confidence, unsure lines, length, regions or marginal notes, and the
  lines within each region of a page by confidence. The gallery also filters by how many
  unsure lines and regions a page has, and its filter stands in a column beside the pages.
- The same thing has the same name everywhere: confidence, status, region, selected pages, the list of tags. **Compare**
  stands beside the versions of the text that it compares, and no longer among the ways to show one. A line that is opened
  away from its unsure word leads to it with a button and a key.
- A word that the page reader was unsure of says what else it may be (RA-427): the words that it had in mind stand below the
  line that is being corrected, and one press takes one. The text beside a page has fewer rows above it: the filter and the
  tags have one place.
- A reading that ended because ra-atr was closed or crashed is offered to go on the next time (RA-167): it says how many
  pages are still to be read, and one press reads those.
- A word that the search finds is replaced in the whole volume (RA-128), such as a name that the model misread on many
  pages. Each place is shown first in the handwriting, with its line and, if asked for, its page. A person picks all or
  some of them, and one Undo takes all of it back. It goes by the filter that the word was searched with, such as
  marginal notes alone.
- In the desktop app, a file that is saved over another one takes its place only when it is whole. Before, a full disk or a
  memory stick that was pulled out left neither of them.
- Volumes of other libraries open by the address of their IIIF manifest (RA-131), with the names of their pages and what may
  be done with the pictures. A library that lets no other web page fetch from it is named, with what to do instead.
- Of a large volume of Riksarkivet's or another library's, a person may open only some pages: by their numbers, `12–40, 55`,
  or by pressing their small pictures. More of them can be added later.
- **Read it as a table** is offered above lines that stand in columns, as the cells of a table do (RA-169). Where the table
  lacks more than one in ten of the lines' words, that is said, and Undo brings the lines back.
- **Search** goes through all volumes by words (RA-139). The pages that fit best come first, each with the lines that fit,
  and old spellings and misread letters are allowed for.
- What is searched, filtered or looked for is chosen in lists with several ticks, in which nothing ticked means all: one row
  above the search in place of four, and the same list above the pages and on a page. Each page in the gallery shows
  which tags it has, and a tag of one's own can be made where the kinds are chosen.
- **Search by meaning** finds pages that say it in other words (RA-139): *theft of metal* leads to the page about stolen
  zinc. It is a switch on the search page, off at first, and its model of 135 MB runs on the person's own computer. Of 42
  questions in today's words, the right passage was among the first three for 23, and for 15 by words alone. What is
  left: the time on an old computer has not been measured, and a search for a name alone also lists a few pages that have
  nothing to do with it.
- A region that is a note in the margin is called one by itself when a page is read, by where it stands (the first half of
  RA-231). It is a rule and no model, and a careful one: on the example pages it finds the one note there is, and takes
  nothing else for one. A kind that a person has chosen stays.
- Words are tagged as a person, a place, a date or a kind of one's own (RA-172). A list has everybody who is named in a
  volume and leads to each, and TEI, PAGE XML, Excel, CSV and JSON hold the tags.
- A model suggests what to tag (RA-416): it finds people, places and dates on a page, and the person says yes or no to each.
  It looks for a kind that the person has made, too. It is a GLiNER2.5 that was trained further on old Swedish texts, and it runs
  on the person's own computer. On texts that it had not seen, it found 96 in 100 persons, 87 places and 91 dates.
- The app reads with the Swemotron-HTR of 26 December 2026 (RA-235). It makes fewer mistakes, above all in Danish, German
  and Norwegian hands, and is as fast. The examples have been read anew with it.
- A computer without a graphics card shows where each word stands, too, and what the model looked at. Before, this was
  missing there with Swemotron-HTR.
- A page can be read by Claude, with an API key of one's own that is kept for the visit only. What leaves the computer
  and what a page costs is said first. It was tried against a stand-in, and not yet with a real key (RA-186).
- One key, `K`, leads through everything that is left to check in a volume. When a page has no unsure line left, ra-atr
  names the next page that has one, and the same key goes there. Before, each page had to be opened to see whether there
  was anything to check on it.
- A large volume takes a quarter of the memory: 142 MB for a trial volume of 1,000 pages instead of 565. When all of it is
  exported as text, the window stands still for less than half a second. Before, it was almost four.
- A person can say what a region is, such as a heading or a note in the margin, and what is read first: a region, or a
  line in it, is moved earlier or later in the text. The numbers on the page follow, and so does every file that is
  exported.
- Undo shows what it changes, also when the text has been moved away from it.
- A line that the model left out can be written, one that holds two can be split, and two halves can be joined, as in any
  other text. While it is written, the piece of the page where it is missing stands above the field, and afterwards
  ra-atr finds its words on the page: 94 of 100 on the example pages.
- The whole app was gone through once more, in windows of several sizes, in both languages, in the desktop window and with
  volumes of a person's own. A volume of a few scans now fills the gallery with large pictures. A volume is named after
  its numbered files: "Släkten 01–06". Notices no longer lie over the buttons of an open window. In the desktop window
  the menus over a page open again, and so do those of the regions beside it, and the last lines of a region are not cut
  off beside a narrow text. What a menu opens stays open when the mouse moves on, and a double click in a menu does a
  thing once.
- At every change the built app is used as a person uses it: the tour, corrections, drawn frames, comparing, saving in
  every format, the gallery with the keyboard alone, and windows of three sizes. This runs in Chromium with WebGPU and
  without, in Firefox and in WebKit. Two faults that it found are mended: several files chosen together were opened in
  the dialog's order and not in that of their names, and in the gallery a quick Enter after an arrow key opened the page
  before.
- A frame drawn round a line or two is read far better. The models know whole pages only and often wrote such a line
  twice, so now they are shown it on a blank page.
- The start page asks what to read. One field takes files, a folder or a page of the archive, and below it a person goes
  on with the page where they were last.
- The tools over a page say what they are for. One menu has all that is drawn on the page: several layers at once, each
  with its colour and strength. Another has what is done with the picture, and explains how to cut, crop and turn it.
- What there is to know about a page opens beside its name. The page numbers stand under the small pictures, also in a
  volume of thousands, and the model's button says whether it runs on the graphics card, on the processor or on a
  server.
- The numbers of regions stand in the margin where they would cover words. The keys for the zoom work wherever the
  keyboard is.
- The start page shows what the app does: a handwritten line becomes text before one's eyes, its names are marked, and the
  lion reads along. The writing of an open book drifts behind the start page, the volumes, the gallery, the search and the viewer. A picture that
  is pressed grows into its page, a line that is checked lights up, and a tag is painted on its word.
- What changes is seen to change: panels slide open, sorted and filtered pages glide to their new places, new search
  results and text that is being read come in softly, a line that Undo changed lights up, and so does the word that a page
  was opened for. All of it is short, and is left out for whoever has asked their computer for less motion.
- The search waits for a pause in the typing, and no longer flashes at each letter.
- A search for words that finds nothing offers to search by meaning, with one press.
- Several scans are cut, cropped or turned at once: they are selected in the gallery, one frame is set for all of them,
  and small pictures show what comes of each. One press takes it back (RA-437).
- The search asks whether it goes by words or by meaning, in one choice of two.
- "Show me how it works" leads through the example letter in the app itself, in five steps. It begins only when it is asked
  for.
- The guide begins for people who are not technical, with a page to try and a picture at each step. Every task has a
  page of its own. What was no longer true is gone, and the technical pages are half as long.
- Each example page says what it is, what to try on it and where it comes from.
- The list of models goes by the pages that they read. It says how long a page takes on this computer, and leads to each
  model's own page.
- ra-atr leaves the computer room for other work: a model gives its memory back when nothing was read for ten minutes,
  and a processor core or two stay free. The desktop app takes 5 GB while it reads. Before, it took twice that at
  times, and could crash.
- What two rounds of testing found is mended. The worst of it: pictures that were still being copied when the window
  closed are asked for again, who is typing is no longer taken to another page, a page whose server broke off is marked
  as incomplete, and a damaged file is told of before it replaces anything.
- The gallery can be used with the keyboard alone. Cells that are copied in a spreadsheet land in cells of their own.
- A page or a volume is saved as a Word or an Excel file, with real headings and tables. Microsoft's own checker finds
  no error in them. Nobody has opened one in Word or Excel itself yet.
- The start page needs a fifth less of scripts, although the app can do more.
- While a page is read again, its former text counts until the new one is whole: in an export, and in the question
  before a volume is removed.
- A page is read again with a prompt of one's own, and a model of any maker is asked for the regions of a page.
- A large table gets the whole window, says which rows do not fit, and is put right there. Tables are saved as CSV with
  their own rows and columns. A line that the model wrote beside a table's cells is kept.
- Two texts of a page are compared side by side, and the readings of a whole volume by their mistakes. A page is read
  with another model from there.
- Transcriptions are imported from PAGE XML, ALTO and plain text.
- The desktop app opens folders that are larger than the computer's memory. It was tried on Mac, Windows and Linux.
- A slow graphics card reads a page in small steps, so that the computer stays usable meanwhile.

## Next

Why, and when each is done, stands under [Later](#later).

1. **RA-442:** open the desktop app without a warning. Waits for Riksarkivet's certificates.

## Not planned

- **Accounts, storage on a server of ours, and several people in one volume at the same time.** Decided on 23 December
  2026: ra-atr keeps nothing outside the person's own computer, and no server of its own holds volumes or a queue. So it
  stays light enough to be a static site, a desktop app and a Hugging Face Space.
  [The architecture](docs/architecture/index.md#no-server-of-its-own) says how a person gets along without such a server.
- **A table read a second time, close up (RA-419).** Measured on 29 December 2026 on some 600 tables, cut out as they
  are and enlarged. The second reading was no better on any kind of page, and worse for the smallest tables. A person can
  still have a region read again.
- **Links between two tags (RA-417)**, such as a person and the place that they live in. Decided on 29 December 2026: the
  workbench has them already, and two tools that do the same would be double work. What ra-atr exports says from which
  letter to which a tag stands, so the workbench can go on from there.
- **More for assistants' chats (MCP).** Decided on 26 December 2026: nothing more is built for them until ra-atr runs as
  a hosted app or API that an assistant can reach. The trial was taken out on 30 December 2026: nobody used it, and it
  had to be tested and kept up with each change. It is in the history up to `b1784cd`, in `frontend/packages/mcp`, with
  what was left to do (RA-401 to RA-414) in its `DESIGN.md`.
- **A volume saved as a website (RA-173).** Decided on 29 December 2026. Whoever wants to share a text saves it as Word,
  Excel or a searchable PDF.

## Decisions

| | Question | Proposal, and why | Waits for it |
|---|---|---|---|
| D-13 | Does ra-atr keep the look that it shares with Riksarkivet's other apps, or does it get another? | **It keeps the shared look** (decided on 30 December 2026). Others were built and shown beside it. What makes the app better is finish and not another style: parts that are alike everywhere, a crisp feel, and motion where it says something | RA-182 |
| D-12 | May the version that the documentation describes go to Riksarkivet's public Space? | **Yes, once the owner has tried it in a private Space** (decided on 29 December 2026). The guide goes with it: its first page leads there. [The Space](https://huggingface.co/spaces/Riksarkivet/ra-atr) has the version of 15 December 2026, which looks different. Until then nobody can use the new version without building it. `make deploy` fills the Space | — |
| D-7 | Who builds and runs the server that offers the line models? vLLM cannot run them, and the repository that the documentation used to name for it cannot be found | A folder `serving/` in this repository with a Ray Serve application that speaks the workbench's model protocol, so that one server serves both apps | RA-212 |
| D-9 | Should the app offer the line model of the National Archives of Finland, too? | Yes: on 757 Swedish lines from 1654 to 1899 it got 6.0 % of the characters wrong, against 5.7 % for the newer Swedish Lion and 11.4 % for the older. Nobody knows whether it was trained on some of these lines | RA-230 |
| D-4 | May ALTO and PAGE hold the places of words, as a PDF does for its search? They are worked out from where the model looked and from the ink. In print, 97 of 100 are in the right word; in handwriting only 482 words on four pages have been measured (94 of 100) | No, until their quality is measured on more handwritten pages: these formats state places as facts | RA-120 |
| D-3 | Where do the packages live that other projects can use, `@ra-atr/page-viewer`, `@ra-atr/document` and `@ra-atr/reading`? | In a repository of their own, taken by a pinned commit as the design system is: bun cannot install one folder of another repository, so they cannot be used from here or from the workbench | RA-308 |

## Later

None of these has been begun.

### The look

| | What | Why | Done when |
|---|---|---|---|
| RA-182 | Every part looks and answers alike | A person who has learnt one button, menu or field knows them all, and an app where nothing is a little off feels sure to work in. The look itself stays ([D-13](#decisions)) | Buttons, menus, fields, tabs and lists have the same heights, distances and corners wherever they stand, and the same answer to pointer, press, keyboard and waiting. What moves is short, says what happened, and is left out for whoever wants less motion. **Done so far:** panels, sorting, search, Undo, copying, the buttons that wait or stop, and in the shared design system the menus that unfold from their button, the ticks, the switches and the progress bar. **Left:** the small differences in height and distance between buttons, menus and fields that do the same |

### Reading a page

| | What | Why | Done when |
|---|---|---|---|
| RA-186 | Try Claude with a real key | It has only read against a stand-in. What a page costs is reckoned from prices, and nobody knows how well it reads old handwriting or whether its boxes sit right | It has read the example pages and the pages that the other models were measured on. The guide says what it got right, where its boxes sat, and what a page did cost. **Waits for a key, and a yes to what it costs** |
| RA-169 | A table that came back as lines becomes one by itself | A person has to press the button that the app offers. It is not done unasked, for the model is not good enough at it: most tables that came of such regions in a trial lacked words, some of the others were mixed up or no tables, and few were good. Each took as long as several pages | A newer page reader makes good tables of most such regions. Until then the button and the count of missing words are what helps |
| RA-435 | An empty page stays empty | Swemotron-HTR can write rows of numbers for a page on which nothing is written. The confidence is close to 0, but the text stands there, is searched and comes with the exports | Of empty pages the text is left out, and it is said that nothing was found. No page with writing loses its text by it |
| RA-436 | The line models find all of the text | The model that finds the regions for them now and then passes over a part of a page, or cuts off the beginnings of its lines. What it does not find is not read, and nothing tells | It is measured on how many pages it happens. The regions are found by another model or widened, or the person is told |
| RA-214 | A person is told when a reading passed over a part of the page | It is rare, but the page is shown as read and nothing tells. Of 233 handwritten pages with tables, four had five lines or more left out. On page 6 right of volume `A0065848`, a server left out 32 of 37 | A page with writing that no block covers says so beside its text, and offers to read that part |
| RA-238 | A person is told when a general model's boxes are wrong | Its regions can lie beside the writing, and the text then leads to the wrong place. On 33 printed pages, Qwen3.5-9B put at least nine words in ten into the right region on 22, and Qwen3.5-4B on 12 | The app sees by the ink that is under the regions, or is not, and says so on the page |
| RA-231 | Notes in the margin whose lines stand among those of the text are set apart | A note that the model gives as a region of its own is recognised by now. But the page reader writes a third of such notes' lines in between the lines of the text, and neither can be read then | Those lines are taken out of the text, and are a block of their own, before or after the paragraph it belongs to. The authors of Swemotron-HTR set them apart by the places of the words (`serving/margin_notes.py` in its repository) |
| RA-226 | Empty pages are left out when a volume is read | Covers and film cards are left out already. An empty page is read like any other, which takes time and gives nothing | The app knows such pages beforehand. A model that tells eleven kinds of page apart is published beside the one that cuts openings (`page_kinds.safetensors`, 608 MB: for the browser it has to become smaller) |
| RA-118 | The app chooses between Swemotron-HTR and Nemotron by itself | One is for handwriting, the other for print. In a volume that has both, a person has to choose page by page | Each page is read with the better one, and says which it was. The model of RA-226 tells printed pages, too. **Waits for RA-226** |
| RA-117 | A table that runs over both pages of an opening is saved as one | In an account book, a row often begins on the left page and ends on the right one. Cut in two, each half lacks the columns of the other | It leaves in Word, Excel, Markdown, CSV and TEI with its rows joined. Which openings have one is known (`across` in `finding.ts` of the reading package) |
| RA-232 | A table that the model begins twice stands there once | Its rows count double. Of eight readings of page 37 right of volume `40006558`, a ledger with 35 rows, two came out with 45 | Rows with which the model starts the table again from the top, within the same block, are left out |
| RA-218 | A reader that writes on without end is stopped | No page costs more time. Page 62 right of volume `40004026`, a dense table, is written on for 4,000 tokens and 89 s, where a page of text takes 3 s | An answer whose lines repeat but for a number that grows ends as one does that repeats word for word, and so does one that never closes its first block |
| RA-215 | A person is told when repeated text was left out | What the model writes twice is left out without a word. If it does stand twice on the page, nobody notices | The page's status names how many blocks were dropped, and can show them |

### Correcting a text

| | What | Why | Done when |
|---|---|---|---|
| RA-432 | See in the gallery that a table went wrong | A page says beside a table that its rows do not fit together. In a volume of many pages nobody finds it without opening each | The gallery marks those pages, and can show only them |
| RA-433 | Fewer pages that only look like what was searched for | The search through all volumes also takes words that share half of their letters with the one that was typed, so that a misread word is found. "metal" then finds "Mätharen", an old name, and a short question in another language finds pages that have nothing to do with it. Tried on 30 December 2026 with stricter limits: they missed misread names, or hid pages on which the very word stands. So a limit alone does not do it | It is measured how many misread words would be missed if more of the letters had to agree, and the limit is set by that |
| RA-183 | Transcribe by hand, without a model | Whoever draws a frame round a part of the page has it read, whether they want that or not. On a page that no model has read, nothing can be written at all, so a text that is to serve as the ground truth has to begin with a model's | What is drawn can be left empty, to be written by hand line by line |
| RA-184 | Put many regions in order at once | Each region is moved by one place at a time. If a model has read the columns of a newspaper in the wrong order, a dozen regions have to be moved a dozen places each | The regions are pressed on the page one after the other, in the order in which they are read, or are sorted by where they stand |
| RA-418 | Suggested tags are kept until they are answered | A volume's suggestions are gone when the app is closed or reloaded, and have to be looked for again | They are there at the next visit, beside the tags, and still stand in no file |
| RA-420 | The parts that show tags are shared with the workbench | Both have coloured words in a text, a row of labels and keys for them, built twice | They come from the `ui` repository, and look and work the same in both. How each app keeps its tags stays its own matter. **Decided on 29 December 2026**, and on 30 December that it can wait: until then the two may differ |
| RA-144 | Have replacements of one's own made in every new text | What a model always gets wrong has to be corrected anew in every volume | A list of them is applied to every new text, says how often it did, and can be taken back |
| RA-187 | Replace a word that is cut over two lines, too | When a word is replaced in the whole volume, one that begins on one line and ends on the next is left alone, and has to be corrected by hand: nobody can tell where the new word is to be cut | The app proposes where to cut it, by where the old one was, and shows both lines before they are changed |
| RA-158 | Compare any two texts of a page | One of the two is always the text that the page has now. So the corrected text cannot be held against what the model had read, nor one earlier reading against another | The text as the model had read it can be chosen as well. In **Compare readings**, the figure of each reading opens that reading beside the ground truth |
| RA-166 | Work in an enlarged table as in a spreadsheet | Cells are copied, pasted and emptied one at a time, which is slow in a large table | Several cells are chosen at once, copied, pasted and emptied, also to and from a spreadsheet. Empty columns go in one step, and a word is found without leaving the table |
| RA-168 | See a page's text while the page waits to be read again | If the model server is away, the former text is out of sight until it is back | It is shown until the new one begins |

### Volumes and files

| | What | Why | Done when |
|---|---|---|---|
| RA-421 | A single letter on parchment is not taken for a cover | The app looks at every scan first, and leaves covers and film cards out when a volume is read. A charter on a black ground looks like one to it, so it has to be read by hand | Charters of Riksarkivet's are looked at as pages, and covers and cards are found as well as before |
| RA-422 | Send somebody a link to a library's volume | A link to a volume of Riksarkivet's opens it in any browser. One of another library opens only where it has been opened before | The link has the manifest's address in it, and opens the volume |
| RA-424 | Add pages from the volume itself | Who opened ten pages of 638 has to open the same volume once more for others, and nothing in its menu says so | The volume's menu has **Add pages**, which shows the pages that are not open yet |
| RA-425 | Say what becomes of an opening before it is opened | Five chosen scans become ten pages where each shows two, and the button says five | It is clear before or right after opening that a scan was cut in two |
| RA-127 | See what ra-atr keeps on the computer, and remove it all | Volumes and models stay there until somebody removes them one by one, also on a computer that others use. A model alone takes 1.4 GB or more | The settings name every volume and model with the space it takes, and one button leaves nothing behind |
| RA-165 | Go on with a model's download that was cut off | A file that has not come whole begins anew, and the largest has 880 MB. On a slow connection that can take many tries | What has come of a file is kept, and only the rest of it is fetched |
| RA-180 | Say what the pictures of a folder are, in a file beside them | Whoever has scans often has a list of them, with titles, dates and reference codes. It stays outside the app today, and so do these words in every file that is exported | A CSV or JSON file in the folder gives each picture its title, date and reference code. The app shows them, and writes them into ALTO, PAGE XML and TEI |
| RA-155 | Open a volume from Transkribus without unpacking it | What comes from there as a ZIP file has to be unpacked first | A ZIP file opens as the folder would that it holds, pictures with their transcriptions |
| RA-156 | See where on the page a line of an imported text stands | Plain text has no places, so its lines lead nowhere on the page | Its lines get the places of those that they are like, where a model has read the page. Not tried: giving the text to the page reader, which then looks at the place of each word as if it wrote it. That would need no reading before, and would serve texts from servers that tell no places, too |
| RA-109 | See the text that the archive already has for a page, and search in it | Riksarkivet has transcribed some of its volumes. ra-atr does not show that, and people read such pages once more | A volume with transcriptions in the archive opens with them, marked as the archive's |
| RA-146 | Find a volume of the archive by its title | One has to know its reference code, and to look that up elsewhere | Words in the start page's field for the archive find volumes in its catalogue, those with pictures first, without a search server of our own |
| RA-137 | Go on with the text that a PDF holds already | A PDF that another program has made searchable opens as pictures alone, and has to be read anew | It opens with that text at its places. One with none is read as now |
| RA-116 | Cut a whole volume the way one page was cut, along a slanted gutter, and around a loose leaf | A book that was photographed at a slant has the same fault on every page, but each is cut by itself, and only with an upright line and a rectangle | The cut of one page can be given to all that look like it, its line can be tilted, and a crop can have more than four corners |
| RA-121 | See in the gallery which pages cannot be read | A page whose picture cannot be opened looks there like one that is still to be read, and every reading of the volume tries it again | Such a page, or one whose file is gone, is marked there and is not offered for reading |

### Exports

| | What | Why | Done when |
|---|---|---|---|
| RA-148 | Give corrected pages to whoever trains the models | Models learn from corrected pages. Those that people correct in ra-atr first have to be put into the right form by somebody | A volume's checked lines and pages are saved as pairs of picture and text, in the form that the training of TrOCR and of the page reader takes |
| RA-138 | Export a word in one piece that is written over two lines | Where one line ends in `un¬` or `un-` and the next begins with `der`, a search in the exported file does not find `under` | An export can write the word in one piece, as the search in ra-atr reads it already |
| RA-157 | Take a transcription from Transkribus along and back again | A PAGE XML file from there has a baseline for each line. ra-atr drops them, so they are missing when the file goes back | They are there in the file that is exported, for the lines whose places are still the same |
| RA-119 | Keep what a model writes besides the letters | Nemotron writes what was printed bold or slanted, and formulas. The first is taken out today, and a formula stands there as LaTeX | Bold and slanted words are so in Markdown, Word and TEI, and a formula is shown as one |
| RA-185 | Have the TEI file say what a region is in TEI's own way | A heading, a note in the margin or a page number stands there as a plain block with a word for its kind. TEI has an element for each, and that is what a program for editions looks for | They are `head`, `note` with its place and `fw`, and the file is checked against TEI's rules |
| RA-120 | Take the certainty of each word into other programs | They could then show which words are in doubt, as ra-atr does | ALTO's `WC` and PAGE's `conf` are filled for words. **Waits for D-4** |

### Many pages without a person

| | What | Why | Done when |
|---|---|---|---|
| RA-112 | Read and export a volume in one step | Whoever does this for one volume after another chooses the model, the pages and the format every time, and has to come back when the reading is done | Such settings have a name: which model, what is left out, which formats. One press reads a volume with them and saves the files |
| RA-178 | Have a folder read as files arrive | Where a scanner puts its pictures into a folder, somebody still has to open and read each batch | In the desktop app, a picture that is put into a watched folder is read, and its text is saved beside it |
| RA-143 | Have a folder or a volume read by a script | For thousands of pages, or for work that runs every night, a window is in the way | A command takes a folder, an image ID or a reference code, asks a model server, and writes the files of any export format. The MCP server that was taken out had all but the command: `git show b1784cd:frontend/packages/mcp/README.md` |

### The desktop app

| | What | Why | Done when |
|---|---|---|---|
| RA-434 | Each release publishes its container by itself | The image on Hugging Face is built and pushed by hand, so it can be older than the app on `main` | A tag builds it for both kinds of processor and pushes it, without a stored key ([trusted publisher](https://huggingface.co/docs/hub/containers#pushing-from-github-actions)). |
| RA-442 | Open the desktop app without a warning | Nobody's certificate is on the installers. macOS and Windows warn, and Windows 11 with Smart App Control does not let the app start | The release signs the installers for macOS and Windows where the keys are in the repository's settings. Riksarkivet has to order both certificates: only the organisation can |
| RA-111 | Read with the graphics card in the desktop app | On the processor a page takes minutes, on a graphics card seconds. On Mac and Windows nobody has tried it with one, for GitHub's computers have none | On a Mac with macOS 26 and on Windows, Swemotron-HTR and Nemotron read a page with WebGPU in the installed app. It takes somebody with a Mac and somebody with Windows: `tools/desktop-trial` has tried the rest |
| RA-160 | Read on a Mac with a server that takes its time | In Safari and in the desktop app, a request ends after 60 seconds without an answer: WebKit leaves the limit to macOS ([its source](https://github.com/WebKit/WebKit/blob/webkitgtk-2.50.6/Source/WebCore/platform/network/ResourceRequestBase.cpp#L45)). This is known from the source only, nobody has tried it on a Mac | A page is read there whose server says nothing for two minutes first. `fetch` cannot ask for more, `XMLHttpRequest` can |
| RA-161 | Trust that a picture from the archive is whole, in the desktop app on Linux, too | When a connection breaks off between two pieces of a picture, WebKitGTK takes what has come for all of it | Such a scan is asked for again. A JPEG says itself where it ends |
| RA-136 | Open a saved volume by a double click on its file | One has to open ra-atr first, and the file from there | With the desktop app installed, a `.ra-atr` file opens in it on each of the three systems |
| RA-151 | Find what was just saved | After saving, one has to go and look for the file | The notice after an export or a saved volume has a button that shows the file in its folder |
| RA-428 | The desktop app says why it does not start, and comes back by itself on Windows | Without a working WebView2 a double click does nothing, and nobody is told. If the page's process ends on Windows, as when a model needs too much memory, the window stays empty | A window of the system's says what is missing. On Windows the page is loaded again, as on Linux and macOS |
| RA-429 | Open a large folder on a slow network drive without the window standing still | The size of each file is asked for one by one, on the thread that draws the window. The page may also still write to files that were opened to be read, if somebody got a script into it | A command of the app's own lists a folder with its sizes, and another one reads: 12,000 scans on a slow drive open while the window answers, and `fs:allow-open` is gone from the capabilities |
| RA-135 | Have the newest desktop app | A website is always the newest version. The desktop app stays as it was installed, and does not tell | The app says that there is a newer version, and where it is. |

### Speed and memory

| | What | Why | Done when |
|---|---|---|---|
| RA-426 | Suggest tags better in texts of the 1600s | Since 30 December 2026 the model has also learned from handwritten records of Swedish and Finnish archives. In a royal letter of 1613 it now finds Gustaf Adolph and Carl Philips among their titles, but takes “Drotning til Sweriges” for a place. The names that it learned from there were marked by another model, not by people | Pages of the 1600s that people have tagged are found nearly as well as those of the 1800s. It needs such pages for the test |
| RA-423 | Suggest tags faster | On a graphics card a page takes about two seconds, and it has not been measured on a weak computer | It is measured on one, and is faster with the same suggestions |
| RA-229 | A page takes less than a minute on the graphics of a laptop | On an Intel Iris Xe, measured by the model's author, it takes 76 to 101 s, 53 to 75 of them before the first word: the picture's encoder, and most of that its attention | It is measured at less than that. Tried by the author and given up: strips, 8 bits, windows without training, the processor. Not tried: the attention for Intel's graphics that the coming ONNX Runtime has ([#32702](https://github.com/microsoft/onnxruntime/pull/32702)) |
| RA-239 | Know whether a reader inside the desktop program is worth it | The web views of Linux, and of Macs before macOS 26, have no WebGPU: a page takes minutes there, although the computer may have a graphics card. A runtime in the program itself (ONNX Runtime, or MLX on a Mac) could use the card. It would make the program larger, and be a second way of reading that has to give the same text | One page is read with it on one system, and it is known how long that takes, how much larger the program gets, and whether the text is the same. Then it is decided |
| RA-240 | A page is read faster on the processor | It takes minutes, and that is all that a computer without a graphics card has. Two things have not been tried: the drafter, which on a graphics card makes the writing 1.4 to 4.3 times as fast, and a cache that stays in the runtime. Today about 100 MB are copied in and out for every token | Both are measured on four cores, and what helps is in the app |
| RA-222 | A page takes no more of the graphics card's memory than it needs | The page reader's cache is laid out for the longest answer, also for a page of three lines | It grows with the text |
| RA-219 | The page readers run on graphics cards with little memory | They need 2.5 GB of it or more, which older cards do not have | A smaller pack (4 or 8 bits) passes the self-check, and is taken where the usual one does not fit |
| RA-227 | Swemotron-HTR and Nemotron write about 15 % faster in the browser | Of the 25 ms of a round, their drafter takes 15. Its graph hands the graphics card 323 pieces of work, at 0.03 ms each | It hands over fewer, with the same text. Counted by hand, 126 of them would go if attention, the turning of positions and the grouped convolutions were one operation each, where ONNX Runtime has them for WebGPU |
| RA-228 | They write faster still where the work is always the same | Handing over the pieces takes about 16 of the 25 ms of a round | The decoder and the drafter run from recorded commands (`enableGraphCapture`), which leaves that out. It needs graphs whose sizes never change, so the model has to be exported anew. **Waits for RA-222** |

### Upkeep

| | What | Why | Done when |
|---|---|---|---|
| RA-205 | Every model in the app has a known origin, a licence and a fixed version | The finders of regions and of lines are the only ones without: [nobody has recorded](docs/getting-started/configuration.md#source-models-and-licences) where they come from, so nobody can say whether they may be used. They and Tridis can also change from one day to the next, for their addresses name `main` | Each names all three. Riksarkivet has finders with a licence, `rtmdet_regions` (MIT) and `yolo26s-handwritten-lines-2` (CC BY 4.0), which could take their place once they are tried on the same pages |
| RA-303 | The built site carries the licence texts of what is bundled into it | Most of these licences ask for it | The site's build writes them to a file beside `licences/OpenMDW-1.1.txt`, and the settings menu links to it |
| RA-145 | Whoever chooses a model sees under which licence it may be used | Swedish Lion 2026 asks for a credit (CC BY 4.0), and the app does not say so | Each model in the dialog names its licence, and the one that asks for a credit says how to give it. **Waits for RA-205** |
| RA-312 | Small faults that were seen on the way are put right | None is worth an entry of its own, but each is in somebody's way | Swedish Lion 2024 has one name in the Swedish interface instead of two. A text whose model gives no confidence has the whole width of its panel, not the empty column beside it. The note that ra-atr is open in another window moves nothing. A page's fault is told in the language that is chosen now. The desktop app says that it passes over links in a folder. A mouse reaches the tip of a line's percentage. A region keeps the name that a person gave it while it is read again |
| RA-305 | The updates that wait are in, or are turned down | Three pull requests of Dependabot are open, and none can go in as it is | #32 (bun 1.5.0), #33 (TruffleHog 3.101.0) and #35 (the frontend's packages) are settled. A step of bun is made in five files at once, as `tool-versions.test.ts` says. #35 brings TypeScript 7, with which `svelte-check` finds none of the page viewer's components |
| RA-310 | The image runs without root by itself | With `docker run`, its server starts as root. Only the chart sees to it that it does not | `docker run` of the site's image runs as a user of its own on a read-only file system |
| RA-309 | The site says what may run on it | Nothing holds back a script that has got into the page. The desktop app has such a rule already | The web server sends a content security policy, and the page readers still load and compute under it |
| RA-304 | The site has no files that nothing uses | `flying-papers.mp4`, `lejonet-bg.jpg` and `head-logo-lion.svg` in `frontend/app/static` are 4 MB in every build. `frontend/public` holds a picture, and a link to a folder on somebody's computer | They are gone, or used. **Waits for the owner's word** |
| RA-311 | The app works with a screen reader, not only by the rules for one | The automatic checks find nothing, but nobody has used it with one | Someone who uses NVDA and someone who uses VoiceOver have opened a page, read it, corrected a line and exported it, and what stopped them is put right |
| RA-307 | The design system has what was made here and knows nothing of ra-atr | Riksarkivet's other apps could use these parts, and a fault in one would be mended for all | These are in `@ui-kit/core`, with their stories and tests: the drop zone, the step track, the menu beside an entry of another menu, the tree with rows of one's own, the filter over a distribution, the panes, the one tooltip of an app and the scrolling that leaves the focus alone (`frontend/app/src/lib/ui`), and the styles for high contrast (`frontend/app/src/app.css`). So is the change to the menus of Bits UI (`frontend/patches`), which the workbench needs as well. Its appearance menu and its colour picker take their words from the app, and the picker also the colours a person keeps and ready ones that are no single colour; the app has its own of both only for want of that (`shell/AppearanceItems.svelte`, and `look/ColourPicker.svelte` in `packages/page-viewer`) |
| RA-439 | A small word alone does not make a page fit | "stöld av metall" also finds pages that only have "af", where the filter leaves so few lines that the word seems rare | How telling a word is, is reckoned on all pages and not only on what the filter leaves |
| RA-440 | Large volumes are made ready for the search by meaning on the graphics card | With full weights and eight passages at a time a strong card took 3.9 ms a passage, and the processor 46 ms with four threads. The 8-bit weights that the app has now are slower on the card, 266 ms. The full ones are 470 MB against 118 MB, so they are for large volumes only, or in 16 or 4 bits first | 4,000 pages are ready in about a minute on a strong card, nobody downloads more than they need, and the reader does not have to wait for it |
| RA-438 | The browser tests never fail by themselves | On 30 December three failed once each in Chromium, while an image was built on the same computer: a button was "not stable" for ten seconds, a format in the export window was "outside of the viewport", and a file of the app could not be fetched. Each passed when it was run again, 74 of 74. Starting and stopping containers beside them does not bring it back | The cause is seen, and is mended in the app or in the tests |
| RA-430 | The largest files of the app are easier to change | Six of them have 700 to 1,600 lines, `library.svelte.ts` and `text-view.svelte.ts` among them, and the small button that is on or off is written in five places | `text-view.svelte.ts` is split into the tables, the tags and the comparison, `Gallery.svelte` into its toolbar and its keys, and the button is one component. Nothing looks or works otherwise |
| RA-308 | The viewer is one package for all of Riksarkivet's projects | ra-atr has a copy of the workbench's viewer. What is mended in one has to be carried over to the other | Both draw pages with the same package. **Waits for D-3** |
| RA-441 | Words are placed on the page without steps | `placeInTurn` and `inTurn` in `packages/reading/src/word-places` were there for the MCP server's window, which had no worker. The app has one | Both are gone with their tests, and the functions that `yield` between steps are plain ones |

## If somebody asks for it

| | What | Why | Done when |
|---|---|---|---|
| RA-171 | A table is filled in from the text | Whoever looks for facts in a volume picks them out of its text by hand. A person would name columns, such as name, date and parish, and fill in one row, and a book of deaths became a table with a row for each person. The models in the browser cannot do it, and nobody has measured how often one on a server is wrong | Claude or a general model fills in a row for each entry. Each cell leads to its place on the page, and a value that is not in the text is marked. It is written in TypeScript after the example of [LangExtract](https://github.com/google/langextract), whose library is Python and too large |
| RA-174 | Personal data can be blacked out before a page is passed on | A volume can hold what not everybody may see | Words that a person picks are covered in the picture and left out of the text of an export, and the volume keeps both |
| RA-175 | A person can leave a note at a line or a page | A doubt or a find cannot be written down where it belongs | The note is in the saved volume and in TEI, and the gallery shows which pages have one |
| RA-176 | Letters that no keyboard has can be written | `ſ`, `ꝑ` and `ā` have to be copied from somewhere else | The field for a line offers such letters, and those that a person adds |
| RA-181 | Text that runs from right to left is shown and written so | The model for print reads Hebrew and Arabic, but here their lines begin at the left, and a full stop stands at the wrong end | The lines, the field for one, the tables and the comparison run as the text does, and a Word file says of such a text that it does |
| RA-177 | ra-atr finds where a new document begins in a volume | A volume often holds many letters or cases, and the gallery shows nothing but pages | The gallery shows the pages of each together, and a person can move where one begins |
| RA-134 | ra-atr can be used where huggingface.co cannot be reached | The models come from there, and without them the app needs a server to read | They are taken from an address that the site's operator names, or from files that a person chooses |
| RA-212 | The line models can be read with on a server | On the processor a page takes them minutes, and vLLM cannot run them | An application behind Ray Serve finds regions with RTMDet and lines with YOLO, reads them with TrOCR, and answers in the workbench's model protocol. ra-atr reads a page there and shows each line in its place. **Waits for D-7** |
| RA-230 | Swedish and Finnish handwriting is read with the line model of the National Archives of Finland | On Swedish handwriting it is about as good as the newer Swedish Lion ([D-9](#decisions) has the figures) | `Kansallisarkisto/multicentury-htr-model` (Apache-2.0) can be chosen in the app. It is exported and tried: a page of 30 lines takes 237 s on four cores. **Waits for D-9** |
| RA-206 | The line models run on the graphics card where it computes right | They run on the processor alone, where a page takes minutes | Regions, lines and TrOCR run on WebGPU after a self-check as the page readers', and on the processor where that fails |
| RA-217 | The certainty of the line models means what it says | Of the words that Swedish Lion gives 85 %, only 66 in 100 are right | 85 in 100 are |
| RA-220 | Tables with many columns come out right | In handwritten tables with eight and more columns, each read as a table of its own, about 30 % of the cells come out beside the one that they stand beside on the page. In all tables it is 68 % | They get the score that the others have. The authors of Swemotron-HTR have a model of its own for tables (`serving/README.md` in its repository, "Tables"). With that one, the app could also read tables a second time without being told to. **Waits for that model, which is not published yet** |
| RA-225 | Printed words have places from every server | Only a server with a plug-in says where each word stands. A page from another shows its regions alone | Words are marked where the rows of a block are clear on the ink. In a trial that put 76 % of all printed words in their place, and on some pages 98 % and more |
| RA-224 | Words stand in their place where text does not run in rows | The app looks for rows, and there are none in a caption printed up along a picture, in the numbers and names strewn over a chart, or in a heading over several columns of a table | The words of each of these have a box round them |
| RA-105 | Any volume and command is reached by typing | Whoever works with the keyboard has to go by way of the menus | Ctrl+K or Cmd+K opens a search over both |
| RA-149 | One page of an opening opens by its address at once | `/viewer?volume=A0065848&page=10-right` shows the whole opening as long as the scan has not been cut | It shows the right page |
| RA-221 | The switch "Attention" works with every engine | Only the page readers show where they looked | The line models show it for each letter group |
| RA-213 | MiniCPM-OCR reads faster with its drafter, as the page readers do | It writes without one in the browser, for its drafter is published as PyTorch weights only | The drafter runs there as an ONNX graph, with the same text |
| RA-237 | The page readers run in Firefox on Linux with an NVIDIA card | Firefox refuses their token table, one buffer of 297 MB: it holds every buffer against the smallest part of the card's memory as well, which has 256 MB there. WebGPU is off in Firefox on Linux unless one turns it on | The table goes to the card in parts |
| RA-302 | The app is checked as strictly as its packages | In the app, the compiler does not warn of a place in a list that may be empty. In the packages it does | `noUncheckedIndexedAccess` is on in `frontend/app/tsconfig.json`. On 28 December 2026 that made 423 errors in the app and 1,447 in its tests |
| RA-141 | Whoever runs ra-atr for many people hears of trouble | The dashboard shows it only to those who look | There are alert rules beside the dashboard: models that do not start, servers that do not answer, pages that fail more often than usual. For a desktop app that is installed already an administrator can set the collector's address, which is part of the build today |
| RA-153 | The desktop app keeps to the habits of each system | On a Mac, "Quit" in the Dock and logging out do not ask first as the window's cross does ([Tauri does not tell the app of them](https://github.com/tauri-apps/tauri/issues/9198)). On Linux the window comes back without its size and place ([Tauri's plugin opens it larger by its frame every time](https://github.com/tauri-apps/plugins-workspace/issues/3553)), and with Wayland it stays behind when a notification is pressed | All three are as people know them. For the last one, the desktop sends a token (`ActivationToken` in [the specification](https://specifications.freedesktop.org/notification/latest/protocol.html)), which Tauri's plugin does not pass on. **Waits for Tauri** |
