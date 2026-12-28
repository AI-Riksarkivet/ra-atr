# Backlog

What ra-atr is still to do. A row says what a person can do when it is done, and how one sees that it is.

- **[Next](#next)** is done in the order in which it stands there. **[After that](#after-that)** is sorted by subject, and
  within each by what helps most. **[If somebody asks for it](#if-somebody-asks-for-it)** is what few would miss.
- **Take a row** by writing your branch into its last column. **Finish it** by removing the row in the pull request that
  closes it: what was done is in the git history.
- **Add a row** when something is left out or found on the way. The numbers of removed rows are not used again: the next
  ones are RA-179, RA-239, RA-313 and RA-415.
- A row that waits for a decision names it (`D-…`). The decisions are the owner's.

## Decisions

| | Question | Proposal | Waits for it |
|---|---|---|---|
| D-12 | May the version that the documentation describes go to Riksarkivet's public Space? | Yes, and the README's link with it. [The Space](https://huggingface.co/spaces/Riksarkivet/ra-atr) has the version of 15 December 2026, and the README leads to [another one](https://huggingface.co/spaces/carpelan/lejonet) of March. Until then nobody can use the new version without building it. `make deploy` fills the Space | — |
| D-11 | May the app read with the Swemotron-HTR of 26 December 2026? | Yes, and RA-169 with it. It is as fast, and [its authors measured](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/blob/d69f2d73dcf1a79c286910c00cc9df56a6e428d0/README.md#this-revision-26-dec-2026) 3.62 % wrong characters on running text against 3.77 % before, and far fewer in Danish, German and Norwegian hands. But it writes fewer tables as tables: each cell comes as a line, until a person has the region read as a table, which works about as well as before | RA-235 |
| D-8 | In whose name is the desktop app published? | `se.riksarkivet.ra-atr`, signed with Riksarkivet's certificates for Apple and Windows if there are any; without them each person has to allow the app by hand | RA-150 |
| D-7 | Who builds and runs the server that offers the line models? vLLM cannot run them, and the repository that the documentation used to name for it cannot be found | A folder `serving/` in this repository with a Ray Serve application that speaks the workbench's model protocol, so that one server serves both apps | RA-212 |
| D-9 | Should the app offer the line model of the National Archives of Finland, too? | Yes: on 757 Swedish lines from 1654 to 1899 it got 6.0 % of the characters wrong, against 5.7 % for the newer Swedish Lion and 11.4 % for the older. Nobody knows whether it was trained on some of these lines | RA-230 |
| D-4 | May ALTO and PAGE hold the places of words, as a PDF does for its search? They are worked out from where the model looked and from the ink. In print, 97 of 100 are in the right word; in handwriting only 482 words on four pages have been measured (94 of 100) | No, until their quality is measured on more handwritten pages: these formats state places as facts | RA-120 |
| D-3 | Where do the packages live that other projects can use, `@ra-atr/page-viewer`, `@ra-atr/document` and `@ra-atr/reading`? | In a repository of their own, taken by a pinned commit as the design system is: bun cannot install one folder of another repository, so they cannot be used from here or from the workbench | RA-308 |

**Settled on 25 December 2026** (it was D-1): what is ported from newer upstream code than the owner's word of 15 December
covers is public by now, in the model's own repository and under its licence, OpenMDW-1.1. `PROVENANCE.md` beside the
reader names every such file.

**Decided on 23 December 2026** (it was D-2): ra-atr keeps nothing outside the person's own computer, and no server of its
own holds volumes or a queue. It stays light enough to be a static site, a desktop app and a Hugging Face Space.
[The design](docs/plans/2026-12-22-studio-design.md) says how a person gets along without such a server. So there are no
accounts, and no two people work on one volume at the same time.

**Decided on 26 December 2026:** nothing more is built for assistants' chats until ra-atr runs as a hosted app or API that
an assistant can reach. The [MCP server](docs/getting-started/mcp.md) that is there stays as it is. What was left to do,
RA-401 to RA-414, stands in [its design](docs/plans/2026-12-25-mcp-design.md#what-is-left).

## Next

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-170 | take a volume along as a Word or an Excel file | Word and LibreOffice open the `.docx` without a complaint, with the headings, paragraphs and tables of each page, and the `.xlsx` with a sheet for each table | — | |
| RA-301 | be sure that a change has not broken the app | CI opens the app in a browser: the sample page, pages turned before their pictures have come (each must have its marks), a drawn region, a prompt changed and the page read with it on a stand-in for a server, the tip in front of each window, an export, the gallery, with WebGPU in software and without | — | |
| RA-130 | put right where a line begins and ends | a line that the model passed over is written by hand, one that holds two is split, and two halves are joined | — | |
| RA-124 | put right what kind a region is, and the order in which regions are read | both can be changed by hand, and the exports follow | — | |
| RA-103 | go from one unsure line to the next, on whichever page it is, and correct each beside its place in the picture | in a volume that is read, one key goes to the next unsure line, that line of the picture is shown above its text, and a corrected line does not come back. Within a page the filter "Unsure" lists them already | — | |
| RA-164 | have a page read by Claude | it reads with an API key of the person's own, which is kept for the visit only. Before the first page it is said that the picture goes to Anthropic, and about what a page costs | — | |
| RA-171 | have what the pages say put into a table with columns of their choice | a person names what they look for, such as name, date and parish. A general model or Claude fills in a row for each page, or for each entry on it. Each cell leads to the place on the page where it was found, and the table is saved as a spreadsheet. Swemotron-HTR and Nemotron cannot do this, they only read. How often such a cell is right has not been tried | — | |
| RA-172 | say of a word what it is, and find all of its kind | people, places and dates can be marked in the text, and so can kinds that a person makes up, each with a name and a colour. A list names all of a kind in the volume and leads to each, and TEI, PAGE and CSV hold them | — | |
| RA-128 | correct the same word in a whole volume | what is found in the volume is replaced in all places or in those one picks, and one Undo takes it back | — | |
| RA-139 | find a word in all volumes at once | a search on the start page names the volumes and pages that it is on, and leads to each | — | |
| RA-131 | open pictures of any library that offers them over IIIF | the address of a manifest opens as a volume, with its title and what may be done with the pictures | — | |
| RA-173 | show a volume to others who do not have ra-atr | a volume is saved as a folder of plain files that any web server shows: its pages beside their text, with a search over all of them | — | |

## After that

### Reading a page

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-235 | The newest Swemotron-HTR reads in the browser | the app is moved to revision `d69f2d73` of its repository ([how](docs/architecture/frontend.md#models-and-licences)), of 26 December 2026, and the examples, the pictures and the figures in the docs are made anew with it. It was tried: the tools that make its graphs pass, and it is as fast. A reading says from then on which version of the model it is from | D-11 | |
| RA-169 | A table that came back as lines is read as one | the app sees by the places of a region's words that they stand in columns, and offers "Read it as a table" beside its name. Of running text it does not say so. Ruled columns stand closer than the model says where it looked: they need the words' places on the ink | D-11 | |
| RA-214 | A person is told when a reading passed over a part of the page | a page with writing that no block covers says so beside its text, and offers to read that part. It is rare: of 233 handwritten pages with tables, four had five lines or more left out. But nothing tells which. On page 6 right of volume `A0065848` a server left out 32 of 37 lines, and the page is shown as read | — | |
| RA-238 | A person is told when a general model's boxes cannot be trusted | a page on which the regions of such a model lie beside the writing says so, by the ink that is under them or is not. On 33 printed pages, Qwen3.5-9B put at least nine words in ten into the right region on 22, and Qwen3.5-4B on 12. Nothing tells which | — | |
| RA-231 | Notes in the margin stand apart from the text beside them | a margin note is a block of its own, before or after the paragraph it belongs to. The page reader writes a third of such notes' lines in between the lines of the text. Its authors set them apart by the places of the words (`serving/margin_notes.py` in the model's repository) | — | |
| RA-226 | An empty page is not read as text | the app knows such pages before it reads a volume and leaves them out, as it does with covers and film cards. A model that tells eleven kinds of page apart is published beside the one that cuts openings (`page_kinds.safetensors`, 608 MB: for the browser it has to become smaller) | — | |
| RA-118 | The app chooses between Swemotron-HTR and Nemotron by itself | a volume with written and printed pages is read with the better one for each, and the page says which it was. The model of RA-226 tells printed pages, too | RA-226 | |
| RA-117 | A table that runs over both pages of an opening leaves as one | an account book's opening, cut into two pages, leaves in Markdown, CSV and TEI with its rows joined. Which openings these are is known (`across` in the reading package's `finding.ts`) | — | |
| RA-232 | A table that the model begins twice stands there once | rows with which it starts the table again from the top, within the same block, are left out. Of eight readings of page 37 right of volume `40006558`, a ledger with 35 rows, two came out with 45 rows that way | — | |
| RA-218 | A reader that writes on without end is stopped | an answer whose lines repeat but for a number that grows ends as one that repeats word for word does, and so does one that never closes its first block. Such a page costs the most time of all: page 62 right of volume `40004026`, a dense table, is written on for 4,000 tokens and 89 s, where a page of text takes 3 s | — | |
| RA-215 | A person is told when repeated text was left out | the page's status names how many blocks were dropped, and can show them | — | |

### Correcting a text

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-115 | start with the pages that need it most | the gallery shows how many unsure lines a page has, and whether the rows of a table on it do not fit together, and sorts by that | — | |
| RA-144 | correct what a model always gets wrong once and for all | a list of one's own replacements is applied to every new text, says how often it did, and can be taken back | RA-128 | |
| RA-158 | compare any two texts of a page | the text as the model had read it, before anything was corrected, is one of those that can be chosen. In **Compare readings**, the figure of each reading opens that reading beside the ground truth. Today one of the two is always the text that the page has now | — | |
| RA-166 | work in an enlarged table as in a spreadsheet | several cells are chosen at once, copied, pasted and emptied, also to and from a spreadsheet. Empty columns go in one step, and a word is found without leaving the table | — | |
| RA-168 | keep the text in view that a page had while it waits to be read again | with the model server away, a page that is to be read again shows its former text until the new one begins | — | |

### Volumes and files

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-127 | see what ra-atr keeps on the computer, and remove it all | the settings name every volume and model with the space it takes, and one button leaves nothing behind, for a computer that others use too | — | |
| RA-167 | go on with a reading that was broken off | when ra-atr is opened after a crash, or after it was closed during a reading, it says which pages were still to be read, and one press goes on with them | — | |
| RA-165 | go on with a model's download that was cut off | what has come of a file is kept, and only the rest of it is fetched. Today a file that is not whole begins anew, and the largest has 880 MB | — | |
| RA-155 | open a volume from Transkribus without unpacking it | a ZIP file opens as the folder that it holds would, pictures with their transcriptions | — | |
| RA-156 | see on the page where a line of an imported text stands | a plain text that is imported gets places: those of the lines that it is like, where a model has read the page. Not tried: giving the text to the page reader, which then looks at the place of each word as if it wrote it. That would need no reading before, and would serve texts from servers that tell no places, too | — | |
| RA-109 | see the text that the archive already has for a page, and search in it | a volume with transcriptions in the archive opens with them, marked as the archive's | — | |
| RA-146 | find a volume of the archive by its title | words in the start page's search find volumes in the archive's catalogue without a search backend, those with pictures first | — | |
| RA-137 | go on with the text that a PDF holds already | a PDF that another program has made searchable opens with that text at its places, and one with none is read as now | — | |
| RA-116 | cut a whole volume the way one page was cut, along a slanted gutter, and around a loose leaf | the cut of one page can be given to all that look like it, its line can be tilted, and a crop can have more than four corners | — | |
| RA-121 | see in the gallery which pages cannot be read | a page whose picture cannot be opened, or whose file is gone, is marked there and is not offered for reading | — | |

### Exports

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-148 | give corrected pages to whoever trains the models | a volume's checked lines and pages are saved as pairs of picture and text, in the form that the training of TrOCR and of the page reader takes | — | |
| RA-138 | export a word in one piece that is written over two lines | an export can write `under` where one line ends in `un¬` or `un-` and the next begins with `der`, as the search reads it already | — | |
| RA-157 | take a transcription from Transkribus along and back again | the baselines in a PAGE XML file are there in the file that is exported, for the lines whose places are still the same. Today they are dropped | — | |
| RA-119 | keep what a model writes besides the letters | what was printed bold or slanted is so in Markdown, Word and TEI, and a formula is shown as one. Nemotron writes both. Today the first is taken out, and a formula stands there as LaTeX | — | |
| RA-120 | take the certainty of each word into other programs | ALTO's `WC` and PAGE's `conf` are filled for words | D-4 | |

### Many pages without a person

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-112 | read and export a volume in one step | the settings of work that is repeated have a name: which model, what is left out, which formats. One press reads a volume with them and saves the files | — | |
| RA-178 | have a folder read as files arrive | in the desktop app a picture that is put into a watched folder is read, and its text is saved beside it | — | |
| RA-143 | have a folder or a volume read by a script | a command takes a folder, an image ID or a reference code, asks a model server, and writes the files of any export format. The MCP server has all but the command | — | |

### The desktop app

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-150 | get the desktop app without building it or signing in | a tag makes a release on GitHub with the installers for the three systems, and the documentation leads there | D-8 | |
| RA-111 | read with the graphics card in the desktop app | on a Mac with macOS 26 and on Windows, Swemotron-HTR and Nemotron read a page with WebGPU in the installed app. `tools/desktop-trial` tries everything else on the three systems, but GitHub's computers have no graphics card: it takes somebody with a Mac and somebody with Windows | — | |
| RA-160 | read on a Mac with a server that takes its time | in Safari and in the desktop app, a page is read whose server says nothing for two minutes first. WebKit leaves the limit for that to macOS ([its source](https://github.com/WebKit/WebKit/blob/webkitgtk-2.50.6/Source/WebCore/platform/network/ResourceRequestBase.cpp#L45)), where it is 60 seconds. `fetch` cannot ask for more, `XMLHttpRequest` can. This is known from the source only: nobody has tried it on a Mac | — | |
| RA-161 | trust that a picture from the archive is whole, in the desktop app on Linux, too | a scan whose connection breaks off in the middle is asked for again. WebKitGTK takes a body that is sent in pieces for whole when the connection is closed between two of them. A JPEG says itself where it ends | — | |
| RA-136 | open a saved volume by a double click on its file | with the desktop app installed, a `.ra-atr` file opens in it on each of the three systems | — | |
| RA-151 | find what was just saved | in the desktop app, the notice after an export or a saved volume has a button that shows the file in its folder | — | |
| RA-135 | have the newest desktop app | the app says that there is a newer version, and where it is | RA-150 | |

### Speed and memory

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-229 | A page takes less than a minute on the graphics of a laptop | on an Intel Iris Xe, measured by the model's author, a page takes 76 to 101 s, 53 to 75 of them before the first word: the picture's encoder, and most of that its attention. Tried by the author and given up: strips, 8 bits, windows without training, the processor. Not tried: the attention for Intel's graphics that the coming ONNX Runtime has ([#32702](https://github.com/microsoft/onnxruntime/pull/32702)) | — | |
| RA-222 | A page takes no more of the graphics card's memory than it needs | the page reader's cache grows with the text instead of being laid out for the longest answer | — | |
| RA-219 | The page readers run on graphics cards with little memory | a smaller pack (4 or 8 bits) passes the self-check, and is taken where the usual one does not fit | — | |
| RA-227 | Swemotron-HTR and Nemotron write about 15 % faster in the browser | the drafter's graph hands the graphics card fewer pieces of work, with the same text. It has 323 for three layers, each costs 0.03 ms to hand over, and a step of the drafter takes 15 of the 25 ms of a round. Counted by hand, 126 of them would go if attention, the turning of positions and the grouped convolutions were one operation each, where ONNX Runtime has them for WebGPU | — | |
| RA-228 | They write faster still where the work is always the same | the decoder and the drafter run from recorded commands (`enableGraphCapture`), which leaves out handing the pieces over: about 16 of the 25 ms of a round. It needs graphs whose sizes never change, so the model has to be exported anew | RA-222 | |

### Upkeep

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-205 | Every model in the app has a known origin, a licence and a fixed version | the finders of regions and of lines, and Tridis, are the only ones without: [nobody has recorded](docs/getting-started/configuration.md#source-models-and-licences) where they come from, and their addresses name `main`. Riksarkivet has finders with a licence, `rtmdet_regions` (MIT) and `yolo26s-handwritten-lines-2` (CC BY 4.0), which could take their place once they are tried on the same pages | — | |
| RA-303 | The built site and the MCP server carry the licence texts of what is bundled into them | the site's build writes them to a file beside `licences/OpenMDW-1.1.txt`, and the settings menu links to it; `ra-atr-mcp --licences` prints those of the executable | — | |
| RA-145 | Whoever chooses a model sees under which licence it may be used | each model in the dialog names its licence, and the one that asks for a credit says how to give it (Swedish Lion 2026 is CC BY 4.0) | RA-205 | |
| RA-312 | Small faults that were seen on the way are put right | Swedish Lion 2024 has one name in the Swedish interface instead of two. The last format of the export window is in sight at a height of 768 pixels. Ctrl+A picks all pages in the gallery instead of marking its words. The note that ra-atr is open in another window moves nothing. A page's fault is told in the language that is chosen now. The desktop app says that it passes over links in a folder. A mouse reaches the tip of a line's percentage | — | |
| RA-305 | The updates that wait are in, or are turned down | Dependabot's pull requests #32 (bun 1.5.0), #33 (TruffleHog 3.101.0) and #35 (the frontend's packages) are settled. A step of bun is made in five files at once, as `tool-versions.test.ts` says. #35 brings TypeScript 7, with which `svelte-check` finds none of the page viewer's components | — | |
| RA-310 | The image runs without root by itself | `docker run` of the site's image runs as a user of its own on a read-only file system, as the chart already has it | — | |
| RA-309 | The site says what may run on it | the web server sends a content security policy, and the page readers still load and compute under it | — | |
| RA-304 | The site has no files that nothing uses | `flying-papers.mp4`, `lejonet-bg.jpg` and `head-logo-lion.svg` in `frontend/app/static` (4 MB in every build) are gone, or used, and so is the folder `frontend/public`: a picture, and a link to a folder on somebody's computer | the owner's word that they are not needed | |
| RA-311 | The app works with a screen reader, not only by the rules for one | someone who uses NVDA and someone who uses VoiceOver have opened a page, read it, corrected a line and exported it, and what stopped them is put right | — | |
| RA-307 | The design system has what was made here and knows nothing of ra-atr | these are in `@ui-kit/core`, with their stories and tests: the drop zone, the step track, the tree with rows of one's own, the filter over a distribution, the panes, the one tooltip of an app and the scrolling that leaves the focus alone (`frontend/app/src/lib/ui`), and the styles for high contrast (`frontend/app/src/app.css`). Its appearance menu and its colour picker take their words from the app, and the picker also the colours a person keeps and ready ones that are no single colour; the app has its own of both only for want of that (`shell/AppearanceItems.svelte`, and `look/ColourPicker.svelte` in `packages/page-viewer`) | — | |
| RA-308 | The viewer is one package for all of Riksarkivet's projects | ra-atr and the workbench draw pages with the same package | D-3 | |

## If somebody asks for it

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-174 | Personal data can be blacked out before a page is passed on | words that a person picks are covered in the picture and left out of the text of an export, and the volume keeps both | — | |
| RA-175 | A person can leave a note at a line or a page | the note is in the saved volume and in TEI, and the gallery shows which pages have one | — | |
| RA-176 | Letters that no keyboard has can be written | the field for a line offers letters such as `ſ`, `ꝑ` and `ā`, and those that a person adds | — | |
| RA-177 | ra-atr finds where a new document begins in a volume | the gallery shows the pages of each letter or case together, and a person can move where one begins | — | |
| RA-134 | ra-atr can be used where huggingface.co cannot be reached | the models are taken from an address that the site's operator names, or from files that a person chooses | — | |
| RA-212 | The line models can be read with on a server | an application behind Ray Serve finds regions with RTMDet and lines with YOLO, reads them with TrOCR, and answers in the workbench's model protocol; ra-atr reads a page there and shows each line in its place | D-7 | |
| RA-230 | Swedish and Finnish handwriting is read with the line model of the National Archives of Finland | `Kansallisarkisto/multicentury-htr-model` (Apache-2.0) can be chosen in the app. It is exported and tried: a page of 30 lines takes 237 s on four cores | D-9 | |
| RA-206 | The line models run on the graphics card where it computes right | regions, lines and TrOCR run on WebGPU after a self-check as the page readers', and on the processor where that fails | — | |
| RA-217 | The certainty of the line models means what it says | of the words that Swedish Lion gives 85 %, 85 in 100 are right; today it is 66 | — | |
| RA-220 | Tables with many columns come out right | handwritten tables of eight and more columns, each read as a table of its own, get the score that the others have: today it is about 30 % for cells beside their right neighbour, against 68 % for all tables. The authors of Swemotron-HTR have a model of its own for tables (`serving/README.md` in its repository, "Tables"). With that one, the app could also read tables a second time without being told to | That model, which is not published yet | |
| RA-225 | Printed words have places from every server | words on pages from a server without the plug-in for word positions are marked where the rows of a block are clear on the ink. In a trial that put 76 % of all printed words in their place, and on some pages 98 % and more | — | |
| RA-224 | Words stand in their place where text does not run in rows | the caption printed up along a picture, the numbers and names strewn over a chart, and a heading over several columns of a table have a box round each of their words | — | |
| RA-105 | Any volume and command is reached by typing | Ctrl+K or Cmd+K opens a search over both | — | |
| RA-149 | One page of an opening opens by its address at once | `/viewer?volume=A0065848&page=10-right` shows the right page also if the scan has not been cut yet; today it shows the whole opening | — | |
| RA-221 | The switch "Attention" works with every engine | the line models give where they looked for each letter group, as the page readers do | — | |
| RA-213 | MiniCPM-OCR reads faster with its drafter, as the page readers do | its drafter, published as PyTorch weights only, runs as an ONNX graph in the browser with the same text | — | |
| RA-237 | The page readers run in Firefox on Linux with an NVIDIA card | their token table goes to the card in parts. As one buffer of 297 MB Firefox refuses it: it holds every buffer against the smallest part of the card's memory as well, which has 256 MB there. WebGPU is off in Firefox on Linux unless one turns it on | — | |
| RA-302 | The app is checked as strictly as its packages | `noUncheckedIndexedAccess` is on in `frontend/app/tsconfig.json`. On 28 December 2026 that made 423 errors in the app and 1,447 in its tests | — | |
| RA-141 | Whoever runs ra-atr for many people hears of trouble | there are alert rules beside the dashboard: models that do not start, servers that do not answer, pages that fail more often than usual. For a desktop app that is installed already an administrator can set the collector's address, which is part of the build today | — | |
| RA-153 | The desktop app keeps to the habits of each system | on a Mac, "Quit" in the Dock and logging out ask as the window's cross does ([Tauri does not tell the app of them](https://github.com/tauri-apps/tauri/issues/9198)). On Linux the window comes back with its size and place ([Tauri's plugin opens it larger by its frame every time](https://github.com/tauri-apps/plugins-workspace/issues/3553)), and with Wayland it comes to the front when a notification is pressed: the desktop sends a token for that (`ActivationToken` in [the specification](https://specifications.freedesktop.org/notification/latest/protocol.html)), which Tauri's plugin does not pass on | Tauri | |
