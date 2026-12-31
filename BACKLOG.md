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
entry, with its reason. The numbers of removed entries are not used again: the next ones are RA-189, RA-242, RA-314 and
RA-443.

## Status

As of 31 December 2026.

**Being done:** nothing. What comes first stands under [Next](#next).

**Finished lately** (26 to 31 December):

- A page on which the model passed over a part is read once more by itself, smaller, and the fuller text is taken. Beside it stands how many words came of it (RA-214)
- A word that a model always gets wrong is replaced in every text that is read from then on. The list is in the settings, with its switch, and each page says how many lines it was done in and takes it back (RA-144)
- Riksarkivet can be looked through on the start page (RA-146), by subject or by time, down to a single volume, which opens
  at a press. Nobody has to know a reference code for that any more.
- Cells of an enlarged table are copied and pasted in Firefox, too.
- A list of what the pictures are can be dropped on the volume when it is open already (RA-188), and that can be taken back.
- A small word that is everywhere no longer makes a page fit where a filter leaves few pages (RA-439): how much a word says
  is reckoned on all pages.
- Any two texts of a page are compared (RA-158): what a person has corrected beside what the model had read, or two readings
  of before. In **Compare readings**, each figure opens that reading beside the ground truth.
- A PDF that holds text opens with it, each line at its place, and it can be searched and compared with what a model reads
  (RA-137). It is not taken as ground truth. Tried on our own PDFs, two born digital, and two
  scanned at a library, from 1896 and 1914. Tables come as many small regions.
- A CSV or JSON file beside the pictures says what they are (RA-180): the title, date and reference code of each are shown,
  are kept with the volume, and stand in TEI and PAGE XML. ALTO has a place for the reference code alone.
- Many regions are put in order at once (RA-184): they are pressed on the page one after the other, or sorted by where they
  stand.
- A person can write a page's text without a model (RA-183): a frame that is drawn on the page is read, or is left empty to
  be written in line by line.
- A page whose picture cannot be shown, or whose file is gone, is marked so in the gallery and its filter, and is not offered
  for reading (RA-121).
- A ZIP file, such as Transkribus exports, opens as the folder would that it holds, pictures with their transcriptions
  (RA-155). Nothing of it is unpacked before it is asked for.
- Empty pages are marked, and left out when a volume is read, as covers are (RA-226). Two in three are found; of 31,202
  written pages two were taken for empty, each with a faint date and nothing else.
- Typing in the gallery of a long volume stays quick after all of it was scrolled past, since only the pages near the view
  are made. In a volume of 1,000 pages the longest stop went from about 1.1 seconds to 0.2.
- The desktop app says which links in a folder it passes over, and the button that accepts an unsure line says how sure the
  model was (RA-312): the figure itself makes way for the buttons as soon as a mouse comes near it.
- An export writes a word in one piece that is cut over two lines, if asked for (RA-138): in Word, plain text, Markdown, ALTO
  and TEI. It joins the words that the search takes for one.
- The baselines of a PAGE XML file from Transkribus are kept and written again (RA-157), for the lines that nobody has moved,
  divided or joined. Tried with files made for the tests, not yet with Transkribus itself.
- A TEI file has headings as `head`, marginal notes and footnotes as `note`, and page numbers, headers and footers as `fw`
  (RA-185). A test checks it against TEI's own rules. A kind of region with a space in its name broke them before.
- **Training data** in the export window has the lines that a person has checked or corrected, as pictures with their text
  (RA-148). It is the form that TrOCR is trained on. Tried with Hugging Face's `datasets`; nobody has trained on it yet.
- An enlarged table is worked in as in a spreadsheet (RA-166). Several cells are chosen, copied, pasted and emptied at once,
  also to and from a spreadsheet, each as one step for Undo. Empty columns go in one step, and Ctrl+F finds a word there.
- **Kept on this computer…** in the settings names every volume and model with its size, and **Remove everything** there leaves
  nothing of the person's behind (RA-127). Tried with two windows in four browsers and in the desktop app on Linux.
- A model's download goes on where it was cut off, also in the middle of a file (RA-165). Tried with small files; not yet with
  a whole model on a slow line.
- The desktop app shows a saved file in its folder (RA-151), and says when there is a newer version (RA-135). It asks GitHub
  once a day at most, installs nothing, and has a switch in the settings. Tried on Linux; not yet on Windows and macOS.
- The site sends a content security policy (RA-309), and the page carries it too, so a Space without a server of ours has it.
- The site's image runs without root and on a read-only file system (RA-310), and the licences of what the site is made of are
  a file in the settings menu (RA-303). The desktop app's Rust packages are not in it yet (RA-445).
- A volume from an archive or library has **Add pages** in its menu (RA-424), with the pages that are not open yet. The
  window for choosing pages says that a scan of two pages is cut in two (RA-425), and a link to the right page of such a
  scan opens that page at once (RA-149).
- A link to another library's volume opens it in any browser (RA-422). Whoever follows it sees first which site it is from.
- Suggested tags wait until they are answered, also over days (RA-418). They stand in no file before that.
- The gallery marks the pages where a table went wrong, and shows only those if asked (RA-432).
- While a page waits for a server that is away, its former text stands there and can be corrected (RA-168). From a server
  that hangs without a word it is out of sight until that counts as away.
- A volume is read and saved in one step (RA-112): **Export** has the switch **Read the unread pages first**, and the file
  comes when the reading is done. The model and the format are remembered from the last time, so there is nothing to give a
  name to.
- An empty page or form stays empty (RA-435). What the page reader hardly believed in itself is left out where that is half
  of the lines or more, and the app says how many lines that was. The printed headings of a form stay.
- A reading in which the model has lost its way is ended (RA-218), where it wrote on for up to a minute and a half before.
- Pictures and a video that nothing used any more are gone from the repository (RA-304).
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
  on the person's own computer. On texts that it had not seen, it found 96 in 100 persons, 88 places and 83 dates.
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
- Every part looks and answers alike (RA-182): buttons, menus, fields, tabs and lists have the same heights and corners
  wherever they stand. Menus unfold from their button, and ticks, switches and progress bars move.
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
- **Telling a person when repeated text was left out (RA-215).** Looked at on 31 December 2026: only a block is dropped that
  lies on the same place as an earlier one and has its words, or whose lines are copied from the block it lies over. That is
  the same ink read twice, so nothing of the page is lost. A page whose reading ran in a circle says already that it was
  read in part.
- **Four of the small faults of RA-312.** Looked at on 31 December 2026: the column beside a text without confidence holds the
  buttons of its lines, so it is not empty for nothing. The note about windows of different versions comes once, and has to be
  seen. A fault that is shown while the language is changed is told in the new one as soon as the page is asked for again. And a
  region that is read again has its given name back when it is done.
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
- **Leaving out lines that stand twice where the processor reads (RA-444), and tables that begin twice (RA-232).**
  Measured on 30 December 2026. On 37 real scans that the processor read, not one of 963 lines was doubled, and what
  looked alike were different entries of a list. None of some 10,000 tables began again from the top. A rule would take away more that
  is right than it would mend. Such lines have a low confidence, and **Sort** shows those first.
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

### Reading a page

| | What | Why | Done when |
|---|---|---|---|
| RA-186 | Try Claude with a real key | It has only read against a stand-in. What a page costs is reckoned from prices, and nobody knows how well it reads old handwriting or whether its boxes sit right | It has read the example pages and the pages that the other models were measured on. The guide says what it got right, where its boxes sat, and what a page did cost. **Waits for a key, and a yes to what it costs** |
| RA-169 | A table that came back as lines becomes one by itself | A person has to press the button that the app offers. It is not done unasked, for the model is not good enough at it: most tables that came of such regions in a trial lacked words, some of the others were mixed up or no tables, and few were good. Each took as long as several pages | A newer page reader makes good tables of most such regions. Until then the button and the count of missing words are what helps |
| RA-436 | The line models find all of the text | The model that finds the regions for them now and then passes over a part of a page, or cuts off the beginnings of its lines. What it does not find is not read, and nothing tells | It is measured on how many pages it happens. The regions are found by another model or widened, or the person is told |
| RA-241 | A part beside other text that was passed over is read by itself | A note in the margin, or one of two columns, can be left out while the text beside it is read. The app looks for rows without any word, and those rows have words. In a trial on 34 difficult pages one lost some ten lines in this way | The app finds writing that no word lies on also beside other text, and has that part read alone |
| RA-238 | A person is told when a general model's boxes are wrong | Its regions can lie beside the writing, and the text then leads to the wrong place. On 33 printed pages, Qwen3.5-9B put at least nine words in ten into the right region on 22, and Qwen3.5-4B on 12 | The app sees by the ink that is under the regions, or is not, and says so on the page |
| RA-231 | Notes in the margin whose lines stand among those of the text are set apart | A note that the model gives as a region of its own is recognised by now. But the page reader writes a third of such notes' lines in between the lines of the text, and neither can be read then | Those lines are taken out of the text, and are a block of their own, before or after the paragraph it belongs to. The authors of Swemotron-HTR set them apart by the places of the words (`serving/margin_notes.py` in its repository) |
| RA-118 | The app chooses between Swemotron-HTR and Nemotron by itself | One is for handwriting, the other for print. In a volume that has both, a person has to choose page by page | Each page is read with the better one, and says which it was. A model that tells eleven kinds of page apart, print among them, is published beside the one that cuts openings (`page_kinds.safetensors`, 608 MB: for the browser it has to become smaller) |

### Correcting a text

| | What | Why | Done when |
|---|---|---|---|
| RA-433 | Fewer pages that only look like what was searched for | The search through all volumes also takes words that share half of their letters with the one that was typed, so that a misread word is found. "metal" then finds "Mätharen", an old name, and a short question in another language finds pages that have nothing to do with it. Tried on 30 December 2026 with stricter limits: they missed misread names, or hid pages on which the very word stands. So a limit alone does not do it | It is measured how many misread words would be missed if more of the letters had to agree, and the limit is set by that |
| RA-420 | The parts that show tags are shared with the workbench | Both have coloured words in a text, a row of labels and keys for them, built twice | They come from the `ui` repository, and look and work the same in both. How each app keeps its tags stays its own matter. **Decided on 29 December 2026**, and on 30 December that it can wait: until then the two may differ |
| RA-187 | Replace a word that is cut over two lines, too | When a word is replaced in the whole volume, one that begins on one line and ends on the next is left alone, and has to be corrected by hand: nobody can tell where the new word is to be cut | The app proposes where to cut it, by where the old one was, and shows both lines before they are changed |

### Volumes and files

| | What | Why | Done when |
|---|---|---|---|
| RA-421 | A single letter on parchment is not taken for a cover | The app looks at every scan first, and leaves covers and film cards out when a volume is read. A charter on a black ground looks like one to it, so it has to be read by hand | Charters of Riksarkivet's are looked at as pages, and covers and cards are found as well as before |
| RA-156 | See where on the page a line of an imported text stands | Plain text has no places, so its lines lead nowhere on the page | Its lines get the places of those that they are like, where a model has read the page. Not tried: giving the text to the page reader, which then looks at the place of each word as if it wrote it. That would need no reading before, and would serve texts from servers that tell no places, too |
| RA-109 | See the text that the archive already has for a page, and search in it | Riksarkivet has transcribed some of its volumes. ra-atr does not show that, and people read such pages once more | A volume with transcriptions in the archive opens with them, marked as the archive's. Its picture server names a page's ALTO file and lets a browser search in one volume, with the place of each word; whether a browser may fetch the ALTO file itself has to be tried on another network than ours |
| RA-146 | Search all titles in the archive at once | The archive can be looked through by subject and time, one list at a time. Whoever knows a word of the title still has to know which list it is in | Words in the start page's field for the archive find volumes in its catalogue, those with pictures first, without a search server of our own. The picture server has no such search. Whether the catalogue lets a browser ask it has to be tried on another network than ours |
| RA-116 | Cut a whole volume the way one page was cut, along a slanted gutter, and around a loose leaf | A book that was photographed at a slant has the same fault on every page, but each is cut by itself, and only with an upright line and a rectangle | The cut of one page can be given to all that look like it, its line can be tilted, and a crop can have more than four corners |

### Exports

| | What | Why | Done when |
|---|---|---|---|
| RA-148 | Give corrected pages to whoever trains a page reader | Checked lines are saved for the training of TrOCR already. A page reader learns from whole pages, and most pages are read by one: their lines have no place of their own, so none of them is in that file | A volume's checked pages are saved as pictures with their text and its regions. **Waits for** the form that the training takes: nothing in this repository says it |
| RA-119 | Keep what a model writes besides the letters | Nemotron writes what was printed bold or slanted, and formulas. The first is taken out today, and a formula stands there as LaTeX | Bold and slanted words are so in Markdown, Word and TEI, and a formula is shown as one |
| RA-120 | Take the certainty of each word into other programs | They could then show which words are in doubt, as ra-atr does | ALTO's `WC` and PAGE's `conf` are filled for words. **Waits for D-4** |

### Many pages without a person

| | What | Why | Done when |
|---|---|---|---|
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
| RA-428 | The desktop app says why it does not start, and comes back by itself on Windows | Without a working WebView2 a double click does nothing, and nobody is told. If the page's process ends on Windows, as when a model needs too much memory, the window stays empty | A window of the system's says what is missing. On Windows the page is loaded again, as on Linux and macOS |
| RA-429 | Open a large folder on a slow network drive without the window standing still | The size of each file is asked for one by one, on the thread that draws the window. The page may also still write to files that were opened to be read, if somebody got a script into it | A command of the app's own lists a folder with its sizes, and another one reads: 12,000 scans on a slow drive open while the window answers, and `fs:allow-open` is gone from the capabilities |
| RA-445 | The desktop app carries the licences of its Rust packages | Most of them ask for it. The file in the settings menu has those of the site's parts only | The build adds them to the same file, and stops at a package without a licence |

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
| RA-145 | Whoever chooses a model sees under which licence it may be used | Swedish Lion 2026 asks for a credit (CC BY 4.0), and the app does not say so | Each model in the dialog names its licence, and the one that asks for a credit says how to give it. **Waits for RA-205** |
| RA-305 | The updates that wait are in, or are turned down | Three pull requests of Dependabot are open, and none can go in as it is | #32 (bun 1.5.0), #33 (TruffleHog 3.101.0) and #35 (the frontend's packages) are settled. A step of bun is made in five files at once, as `tool-versions.test.ts` says. #35 brings TypeScript 7, with which `svelte-check` finds none of the page viewer's components |
| RA-311 | The app works with a screen reader, not only by the rules for one | The automatic checks find nothing, but nobody has used it with one | Someone who uses NVDA and someone who uses VoiceOver have opened a page, read it, corrected a line and exported it, and what stopped them is put right |
| RA-307 | The design system has what was made here and knows nothing of ra-atr | Riksarkivet's other apps could use these parts, and a fault in one would be mended for all | These are in `@ui-kit/core`, with their stories and tests: the drop zone, the step track, the menu beside an entry of another menu, the tree with rows of one's own, the filter over a distribution, the panes, the one tooltip of an app and the scrolling that leaves the focus alone (`frontend/app/src/lib/ui`), and the styles for high contrast (`frontend/app/src/app.css`). So is the change to the menus of Bits UI (`frontend/patches`), which the workbench needs as well. Its appearance menu and its colour picker take their words from the app, and the picker also the colours a person keeps and ready ones that are no single colour; the app has its own of both only for want of that (`shell/AppearanceItems.svelte`, and `look/ColourPicker.svelte` in `packages/page-viewer`) |
| RA-440 | Large volumes are made ready for the search by meaning on the graphics card | With full weights and eight passages at a time a strong card took 3.9 ms a passage, and the processor 46 ms with four threads. The 8-bit weights that the app has now are slower on the card, 266 ms. The full ones are 470 MB against 118 MB, so they are for large volumes only, or in 16 or 4 bits first | 4,000 pages are ready in about a minute on a strong card, nobody downloads more than they need, and the reader does not have to wait for it |
| RA-438 | The browser tests never fail by themselves | On 30 December three failed once each in Chromium, while an image was built on the same computer: a button was "not stable" for ten seconds, a format in the export window was "outside of the viewport", and a file of the app could not be fetched. Each passed when it was run again, 74 of 74. Starting and stopping containers beside them does not bring it back | The cause is seen, and is mended in the app or in the tests |
| RA-430 | The largest files of the app are easier to change | Six of them have 700 to 1,600 lines, `library.svelte.ts` and `text-view.svelte.ts` among them, and the small button that is on or off is written in five places | `text-view.svelte.ts` is split into the tables, the tags and the comparison, `Gallery.svelte` into its toolbar and its keys, and the button is one component. Nothing looks or works otherwise |
| RA-308 | The viewer is one package for all of Riksarkivet's projects | ra-atr has a copy of the workbench's viewer. What is mended in one has to be carried over to the other | Both draw pages with the same package. **Waits for D-3** |
| RA-441 | Words are placed on the page without steps | `placeInTurn` and `inTurn` in `packages/reading/src/word-places` were there for the MCP server's window, which had no worker. The app has one | Both are gone with their tests, and the functions that `yield` between steps are plain ones |

## If somebody asks for it

| | What | Why | Done when |
|---|---|---|---|
| RA-117 | A table that runs over both pages of an opening is saved as one | In a ship register, a row begins on the left page and ends on the right one. The app cannot do it by itself: of 7,390 openings with a grid on both pages, 13 % have as many rows on both, and in 18 of 24 of these that were looked at the pages are two lists of their own. Their rows, joined, would put one person's figures to another | A person says of an opening that its table goes on, sees both halves side by side, sets right where a row is missing, and it is saved with its rows joined |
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
| RA-221 | The switch "Attention" works with every engine | Only the page readers show where they looked | The line models show it for each letter group |
| RA-213 | MiniCPM-OCR reads faster with its drafter, as the page readers do | It writes without one in the browser, for its drafter is published as PyTorch weights only | The drafter runs there as an ONNX graph, with the same text |
| RA-237 | The page readers run in Firefox on Linux with an NVIDIA card | Firefox refuses their token table, one buffer of 297 MB: it holds every buffer against the smallest part of the card's memory as well, which has 256 MB there. WebGPU is off in Firefox on Linux unless one turns it on | The table goes to the card in parts |
| RA-302 | The app is checked as strictly as its packages | In the app, the compiler does not warn of a place in a list that may be empty. In the packages it does | `noUncheckedIndexedAccess` is on in `frontend/app/tsconfig.json`. On 28 December 2026 that made 423 errors in the app and 1,447 in its tests |
| RA-141 | Whoever runs ra-atr for many people hears of trouble | The dashboard shows it only to those who look | There are alert rules beside the dashboard: models that do not start, servers that do not answer, pages that fail more often than usual. For a desktop app that is installed already an administrator can set the collector's address, which is part of the build today |
| RA-153 | The desktop app keeps to the habits of each system | On a Mac, "Quit" in the Dock and logging out do not ask first as the window's cross does ([Tauri does not tell the app of them](https://github.com/tauri-apps/tauri/issues/9198)). On Linux the window comes back without its size and place ([Tauri's plugin opens it larger by its frame every time](https://github.com/tauri-apps/plugins-workspace/issues/3553)), and with Wayland it stays behind when a notification is pressed | All three are as people know them. For the last one, the desktop sends a token (`ActivationToken` in [the specification](https://specifications.freedesktop.org/notification/latest/protocol.html)), which Tauri's plugin does not pass on. **Waits for Tauri** |
