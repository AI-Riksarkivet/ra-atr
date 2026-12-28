# Backlog

What ra-atr is still to do, in the order it is worth doing within each part. A row says what a person can do when it is
done, and how one sees that it is.

- **Take a row** by writing your branch into its last column. **Finish it** by removing the row in the pull request that
  closes it: what was done is in the git history.
- **Add a row** when something is left out or found on the way. The numbers of removed rows are not used again: the next
  ones are RA-170, RA-238, RA-312 and RA-415.
- A row that waits for a decision names it (`D-…`). The decisions are the owner's.

## Decisions

| | Question | Proposal | Waits for it |
|---|---|---|---|
| D-3 | Where do the packages live that other projects can use, `@ra-atr/page-viewer`, `@ra-atr/document` and `@ra-atr/reading`? | In a repository of their own, taken by a pinned commit as the design system is: bun cannot install one folder of another repository, so they cannot be used from here or from the workbench | RA-308 |
| D-4 | May ALTO and PAGE hold the places of words, as a PDF does for its search? They are worked out from where the model looked and from the ink. In print, 97 of 100 are in the right word; in handwriting only 482 words on four pages have been measured (94 of 100) | No, until their quality is measured on more handwritten pages: these formats state places as facts | RA-120 |
| D-5 | Should these rows be GitHub issues instead? | Yes: others can comment on them then, and pull requests close them | — |
| D-7 | Who builds and runs the server that offers the line models? vLLM cannot run them, and the repository that the documentation used to name for it cannot be found | A folder `serving/` in this repository with a Ray Serve application that speaks the workbench's model protocol, so that one server serves both apps | RA-212 |
| D-8 | In whose name is the desktop app published? | `se.riksarkivet.ra-atr`, signed with Riksarkivet's certificates for Apple and Windows if there are any; without them each person has to allow the app by hand | RA-150 |
| D-9 | Should the app offer the line model of the National Archives of Finland, too? | Yes: on 757 Swedish lines from 1654 to 1899 it got 6.0 % of the characters wrong, against 5.7 % for the newer Swedish Lion and 11.4 % for the older. Nobody knows whether it was trained on some of these lines | RA-230 |
| D-10 | Where can people get the MCP server without building it, and in whose name? | As files for each system and as an image, from this repository's releases | RA-402 |
| D-11 | May the app read with the Swemotron-HTR of 26 December 2026? | Yes, and RA-169 with it. It is as fast, and [its authors measured](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/blob/d69f2d73dcf1a79c286910c00cc9df56a6e428d0/README.md#this-revision-26-dec-2026) 3.62 % wrong characters on running text against 3.77 % before, and far fewer in Danish, German and Norwegian hands. But it writes fewer tables as tables: each cell comes as a line, until a person has the region read as a table, which works about as well as before | RA-235 |

**Settled on 25 December 2026** (it was D-1): what is ported from newer upstream code than the owner's word of 15 December
covers is public by now, in the model's own repository and under its licence, OpenMDW-1.1. `PROVENANCE.md` beside the
reader names every such file.

**Decided on 23 December 2026** (it was D-2): ra-atr keeps nothing outside the person's own computer, and no server of its
own holds volumes or a queue. It stays light enough to be a static site, a desktop app and a Hugging Face Space.
[The design](docs/plans/2026-12-22-studio-design.md) says how a person gets along without such a server. The MCP server,
which came two days later, holds to it: it reads for an assistant and keeps nothing
([its design](docs/plans/2026-12-25-mcp-design.md)).

## The app

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-163 | read a page again with another prompt, and see which text came of which | the menu beside "Read again" asks for the words, a reading keeps them, and the list of a page's texts and the comparison show them | — | |
| RA-164 | have a page read by Claude | it reads with an API key of the person's own, which is kept for the visit only. Before the first page it is said that the picture goes to Anthropic, and about what a page costs | RA-236 | |
| RA-127 | see what ra-atr keeps on the computer, and remove it all | the settings name every volume and model with the space it takes, and one button leaves nothing behind, for a computer that others use too | — | |
| RA-128 | correct the same word in a whole volume | what is found in the volume is replaced in all places or in those one picks, and one Undo takes it back | — | |
| RA-103 | go from one unsure line to the next, on whichever page it is, and correct each beside its place in the picture | in a volume that is read, one key goes to the next unsure line, that line of the picture is shown above its text, and a corrected line does not come back. Within a page the filter "Unsure" lists them already | — | |
| RA-166 | work in an enlarged table as in a spreadsheet | several cells are chosen at once, copied, pasted and emptied, also to and from a spreadsheet. Empty columns go in one step, and a word is found without leaving the table | — | |
| RA-167 | go on with a reading that was broken off | when ra-atr is opened after a crash, or after it was closed during a reading, it says which pages were still to be read, and one press goes on with them | — | |
| RA-169 | be told that a table came back as lines, and have it read as one | the app sees by the places of a region's words that they stand in columns, and offers "Read it as a table" beside its name. Of running text it does not say so. Ruled columns stand closer than the model says where it looked: they need the words' places on the ink | — | |
| RA-168 | keep the text in view that a page had while it waits to be read again | with the model server away, a page that is to be read again shows its former text until the new one begins | — | |
| RA-130 | put right where a line begins and ends | a line that the model passed over is written by hand, one that holds two is split, and two halves are joined | — | |
| RA-138 | export a word in one piece that is written over two lines | an export can write `under` where one line ends in `un¬` or `un-` and the next begins with `der`, as the search reads it already | — | |
| RA-139 | find a word in all volumes at once | a search on the start page names the volumes and pages that it is on, and leads to each | — | |
| RA-165 | go on with a model's download that was cut off | what has come of a file is kept, and only the rest of it is fetched. Today a file that is not whole begins anew, and the largest has 880 MB | — | |
| RA-111 | read with the graphics card in the desktop app | on a Mac with macOS 26 and on Windows, Swemotron-HTR and Nemotron read a page with WebGPU in the installed app. `tools/desktop-trial` tries everything else on the three systems, but GitHub's computers have no graphics card: it takes somebody with a Mac and somebody with Windows | — | |
| RA-112 | keep the settings of work that is repeated, and have a folder read as files arrive | a saved setting reads and exports a volume in one step; in the desktop app a picture put into a watched folder is read | — | |
| RA-105 | reach any volume or command by typing | Ctrl+K or Cmd+K opens a search over both | — | |
| RA-115 | start with the pages that need it most | the gallery shows how many unsure lines a page has, and whether the rows of a table on it do not fit together, and sorts by that | — | |
| RA-116 | cut a whole volume the way one page was cut, along a slanted gutter, and around a loose leaf | the cut of one page can be given to all that look like it, its line can be tilted, and a crop can have more than four corners | — | |
| RA-117 | get a table that runs over both pages of an opening as one table | an account book's opening, cut into two pages, leaves in Markdown, CSV and TEI with its rows joined. Which openings these are is known (`across` in the reading package's `finding.ts`) | — | |
| RA-109 | see the text that the archive already has for a page, and search in it | a volume with transcriptions in the archive opens with them, marked as the archive's | — | |
| RA-110 | find a volume by its reference code when the archive's lookup service is silent | with `oai-pmh.riksarkivet.se` blocked, `SE/RA/420422/01/A I b 1/30` still opens | — | |
| RA-118 | leave the choice between Swemotron-HTR and Nemotron to the app | a volume with written and printed pages is read with the better one for each, and the page says which it was. The model of RA-226 tells printed pages, too | — | |
| RA-119 | keep what was printed bold or slanted | Markdown and TEI hold it for pages that Nemotron read, which writes it; today it is taken out | — | |
| RA-120 | take the certainty of each word into other programs | ALTO's `WC` and PAGE's `conf` are filled for words | D-4 | |
| RA-121 | see every page of a volume in the gallery | a small picture that is missing after a visit that broke off is made again; a page whose picture cannot be opened says so there, and is not offered for reading | — | |
| RA-123 | open a volume of hundreds of pages at once | the window stands still for less than 0.1 s when a volume of 500 pages is opened (0.1 to 0.2 s on 23 December 2026) | — | |
| RA-124 | put right what kind a region is, and the order in which regions are read | both can be changed by hand, and the exports follow | — | |
| RA-131 | open pictures of any library that offers them over IIIF | the address of a manifest opens as a volume, with its title and what may be done with the pictures | — | |
| RA-137 | go on with the text that a PDF holds already | a PDF that another program has made searchable opens with that text at its places, and one with none is read as now | — | |
| RA-155 | open a volume from Transkribus without unpacking it | a ZIP file opens as the folder that it holds would, pictures with their transcriptions | — | |
| RA-156 | see on the page where a line of an imported text stands | a plain text that is imported for a page a model has read gets the places of the lines that it is like | — | |
| RA-157 | take a transcription from Transkribus along and back again | the baselines in a PAGE XML file are there in the file that is exported, for the lines whose places are still the same. Today they are dropped | — | |
| RA-158 | see what one has changed on a page | the text as the model had read it is one of the texts that a corrected page can be compared with | — | |
| RA-159 | see any reading of a page beside the ground truth | in **Compare readings**, the figure of each reading opens that reading beside the ground truth. Today the page opens with the text that it has now, and another reading can only be compared with that one | — | |
| RA-160 | read on a Mac with a server that takes its time | in Safari and in the desktop app, a page is read whose server says nothing for two minutes first. WebKit leaves the limit for that to macOS ([its source](https://github.com/WebKit/WebKit/blob/webkitgtk-2.50.6/Source/WebCore/platform/network/ResourceRequestBase.cpp#L45)), where it is 60 seconds. `fetch` cannot ask for more, `XMLHttpRequest` can. This is known from the source only: nobody has tried it on a Mac | — | |
| RA-161 | trust that a picture from the archive is whole, in the desktop app on Linux, too | a scan whose connection breaks off in the middle is asked for again. WebKitGTK takes a body that is sent in pieces for whole when the connection is closed between two of them. A JPEG says itself where it ends | — | |
| RA-134 | use ra-atr where huggingface.co cannot be reached | the models are taken from an address that the site's operator names, or from files that a person chooses | — | |
| RA-135 | have the newest desktop app | the app says that there is a newer version, and where it is | RA-150 | |
| RA-141 | hear that the app breaks for many people at once | whoever runs it with telemetry gets alert rules beside the dashboard: models that do not start, servers that do not answer, pages that fail more often than usual | — | |
| RA-142 | choose telemetry for a desktop app that is installed already | the collector's address is a setting that an administrator can put on a computer, instead of part of the build | — | |
| RA-143 | have a folder or a volume read by a script | a command takes a folder, an image ID or a reference code, asks a model server, and writes the files of any export format. The MCP server has all but the command | — | |
| RA-144 | correct what a model always gets wrong once and for all | a list of one's own replacements is applied to every new text, says how often it did, and can be taken back | RA-128 | |
| RA-145 | see under which licence a model may be used, where one chooses it | each model in the dialog names its licence, and the one that asks for a credit says how to give it (Swedish Lion 2026 is CC BY 4.0) | — | |
| RA-146 | find a volume of the archive by its title | words in the start page's search find volumes in the archive's catalogue without a search backend, those with pictures first | — | |
| RA-148 | give corrected pages to whoever trains the models | a volume's checked lines and pages are saved as pairs of picture and text, in the form that the training of TrOCR and of the page reader takes | — | |
| RA-149 | get one page of an opening by its address at once | `/viewer?volume=A0065848&page=10-right` shows the right page also if the scan has not been cut yet; today it shows the whole opening | — | |
| RA-136 | open a saved volume by a double click on its file | with the desktop app installed, a `.ra-atr` file opens in it on each of the three systems | — | |
| RA-150 | get the desktop app without building it or signing in | a tag makes a release on GitHub with the installers for the three systems, and the documentation leads there | D-8 | |
| RA-151 | find what was just saved | in the desktop app, the notice after an export or a saved volume has a button that shows the file in its folder | — | |
| RA-153 | end the desktop app on a Mac in any way and lose nothing | "Quit" in the Dock and logging out ask as the window's cross does. Tauri does not tell the app of them yet ([its issue](https://github.com/tauri-apps/tauri/issues/9198)) | Tauri | |
| RA-154 | find the desktop app's window on Linux as it was left | its size and place are kept there, too. Tauri's plugin opens it larger by its frame every time ([its issue](https://github.com/tauri-apps/plugins-workspace/issues/3553)), so only a window that fills the screen comes back as it was | Tauri | |
| RA-162 | get to the pages by pressing a notification on Linux with Wayland | the app's window comes to the front, as it does with X11. The desktop sends a token for that with the press (`ActivationToken` in [the specification](https://specifications.freedesktop.org/notification/latest/protocol.html)), and Tauri's plugin does not pass it on: the window only asks for attention | Tauri | |

## Reading

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-234 | A slow card also gets a little at a time when the writing begins | the decoder's first step, which takes in the whole page at once, is cut into pieces as the vision encoder is. On an Intel Iris Xe it is estimated to take 1.5 to 4 s, in which the screen stands still, once a page | — | |
| RA-235 | The newest Swemotron-HTR reads in the browser | the app is moved to revision `d69f2d73` of its repository ([how](docs/architecture/frontend.md#models-and-licences)), of 26 December 2026, and the examples, the pictures and the figures in the docs are made anew with it. It was tried: the tools that make its graphs pass, and it is as fast | D-11 | |
| RA-236 | A model of any maker knows how to answer | one JSON schema for a page's regions, with their kinds, places and lines, stands in the docs. It is sent with the prompt to servers that can hold a model to it, and what comes back is shown as regions and lines | — | |
| RA-212 | The line models can be read with on a server | an application behind Ray Serve finds regions with RTMDet and lines with YOLO, reads them with TrOCR, and answers in the workbench's model protocol; ra-atr reads a page there and shows each line in its place | D-7 | |
| RA-206 | The line models run on the graphics card where it computes right | regions, lines and TrOCR run on WebGPU after a self-check as the page readers', and on the processor where that fails | — | |
| RA-230 | Swedish and Finnish handwriting is read with the line model of the National Archives of Finland | `Kansallisarkisto/multicentury-htr-model` (Apache-2.0) can be chosen in the app. It is exported and tried: a page of 30 lines takes 237 s on four cores | D-9 | |
| RA-231 | Notes in the margin stand apart from the text beside them | a margin note is a block of its own, before or after the paragraph it belongs to. The page reader writes a third of such notes' lines in between the lines of the text. Its authors set them apart by the places of the words (`serving/margin_notes.py` in the model's repository) | — | |
| RA-213 | MiniCPM-OCR reads faster with its drafter, as the page readers do | its drafter, published as PyTorch weights only, runs as an ONNX graph in the browser with the same text | — | |
| RA-219 | The page readers run on graphics cards with little memory | a smaller pack (4 or 8 bits) passes the self-check, and is taken where the usual one does not fit | — | |
| RA-214 | A person is told when a reading passed over a part of the page | a page with writing that no block covers says so beside its text, and offers to read that part. It is rare: of 233 handwritten pages with tables, four had five lines or more left out. But nothing tells which. On page 6 right of volume `A0065848` a server left out 32 of 37 lines, and the page is shown as read | — | |
| RA-215 | A person is told when repeated text was left out | the page's status names how many blocks were dropped, and can show them | — | |
| RA-218 | A reader that writes on without end is stopped | an answer whose lines repeat but for a number that grows ends as one that repeats word for word does, and so does one that never closes its first block. Such a page costs the most time of all: page 62 right of volume `40004026`, a dense table, is written on for 4,000 tokens and 89 s, where a page of text takes 3 s | — | |
| RA-227 | Swemotron-HTR and Nemotron write about 15 % faster in the browser | the drafter's graph hands the graphics card fewer pieces of work, with the same text. It has 323 for three layers, each costs 0.03 ms to hand over, and a step of the drafter takes 15 of the 25 ms of a round. Counted by hand, 126 of them would go if attention, the turning of positions and the grouped convolutions were one operation each, where ONNX Runtime has them for WebGPU | — | |
| RA-228 | They write faster still where the work is always the same | the decoder and the drafter run from recorded commands (`enableGraphCapture`), which leaves out handing the pieces over: about 16 of the 25 ms of a round. It needs graphs whose sizes never change, so the model has to be exported anew | RA-222 | |
| RA-229 | A page takes less than a minute on the graphics of a laptop | on an Intel Iris Xe, measured by the model's author, a page takes 76 to 101 s, 53 to 75 of them before the first word: the picture's encoder, and most of that its attention. Tried by the author and given up: strips, 8 bits, windows without training, the processor. Not tried: an attention kernel made for such graphics | — | |
| RA-237 | The page readers run in Firefox on Linux with an NVIDIA card | their token table goes to the card in parts. As one buffer of 297 MB Firefox refuses it: it holds every buffer against the smallest part of the card's memory as well, which has 256 MB there. WebGPU is off in Firefox on Linux unless one turns it on | — | |
| RA-217 | The certainty of the line models means what it says | of the words that Swedish Lion gives 85 %, 85 in 100 are right; today it is 66 | — | |
| RA-220 | Tables with many columns come out right | handwritten tables of eight and more columns, each read as a table of its own, get the score that the others have: today it is about 30 % for cells beside their right neighbour, against 68 % for all tables. The authors of Swemotron-HTR have a model of its own for tables (`serving/README.md` in its repository, "Tables"). With that one, the app could also read tables a second time without being told to | That model, which is not published yet | |
| RA-232 | A table that the model begins twice stands there once | rows with which it starts the table again from the top, within the same block, are left out. Of eight readings of page 37 right of volume `40006558`, a ledger with 35 rows, two came out with 45 rows that way | — | |
| RA-216 | Formulas can be read | formulas, which Nemotron writes as LaTeX, are shown as characters | — | |
| RA-224 | Words stand in their place where text does not run in rows | the caption printed up along a picture, the numbers and names strewn over a chart, and a heading over several columns of a table have a box round each of their words | — | |
| RA-225 | Printed words have places from every server | words on pages from a server without the plug-in for word positions are marked where the rows of a block are clear on the ink. In a trial that put 76 % of all printed words in their place, and on some pages 98 % and more | — | |
| RA-226 | An empty page is not read as text | the app knows such pages before it reads a volume and leaves them out, as it does with covers and film cards. A model that tells eleven kinds of page apart is published beside the one that cuts openings (`page_kinds.safetensors`, 608 MB: for the browser it has to become smaller) | — | |
| RA-221 | The switch "Attention" works with every engine | the line models give where they looked for each letter group, as the page readers do | — | |
| RA-205 | A line model stays the same until ra-atr says otherwise | every address in `model-config.ts` names a revision instead of `main` | — | |
| RA-222 | A page takes no more of the graphics card's memory than it needs | the page reader's cache grows with the text instead of being laid out for the longest answer | — | |

## In a chat

What an assistant can do with ra-atr's [MCP server](docs/getting-started/mcp.md).

**Decided on 26 December 2026:** nothing more is built here until ra-atr runs as a hosted app or API that an assistant can
reach. The server that is there stays as it is.

| | A person can | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-401 | see the page beside its text in the chat they use | someone has opened a scan, dropped a picture and saved a file in Claude, in VS Code and in ChatGPT, and what did not work is put right or written down. So far only the MCP Inspector, the test chat of the project that defines apps, and a small chat of our own have shown the app | — | |
| RA-402 | get the server without building it | a release has the executable for Linux, macOS and Windows, tried on each, a bundle that Claude Desktop installs by a double click, and the image | D-10 | |
| RA-403 | attach a picture to a message, and have it read | the server takes files by MCP's Files extension, once the SDK and a chat have it. It is a draft; today a picture is dropped into the app | the extension | |
| RA-405 | correct a word in the chat | a line that is changed there is what the assistant goes on with, and what is saved | — | |
| RA-406 | have PDFs and TIFFs read | the pages of such files in a folder are listed and read as pictures are | — | |
| RA-407 | use a shared server that knows who may use it | the server takes part in MCP's sign-in (OAuth) with an identity provider that is named to it. Today the web server before it has to ask | — | |
| RA-408 | run the server in the cluster | the chart has a deployment for it, off unless asked for, and the dashboard shows its calls. With more than one copy it sets `RA_ATR_MCP_STEERING=false`, as an open reader has to ask the server that the assistant asked | — | |
| RA-409 | go on in ra-atr with what was read in the chat | a button in the chat opens the scan in the app, with the text that is there already | — | |
| RA-410 | have a scan read as it is, where it was cut wrongly | the call and the app in the chat can ask for the whole scan | — | |
| RA-411 | find what they read in the chat's app when they open the conversation again | the app hands the open page and the search to the chat to keep (`ui/set-view-state`), and shows them again; another scan than the one in the conversation is offered, not read unasked. It is a draft of the Apps extension that no chat is known to have, but the project's test chat does | the draft | |
| RA-412 | have the assistant show something in the reader where the server runs in several copies | the app offers `show_in_reader` to the chat itself, as the Apps extension lets it in a draft. Then no server has to know which readers are open. Until a chat can be asked whether it has this, the assistant would see the tool twice | the draft | |
| RA-413 | have the server with the desktop app | the installer brings it along, and the app shows what to paste into Claude Desktop, Claude Code and VS Code, with the model server that it is connected to. The assistant can list and read the volumes that are kept in the app, too, if the person allows it: today the server knows nothing of them. Tried on Linux, macOS and Windows | — | |
| RA-414 | let an assistant in their browser work on the page that is open | the web app offers reading, search, showing a place and export as WebMCP tools, with whatever model the app reads with, so that nothing has to be installed. In December 2026 Opera and ChatGPT Desktop have it, and Chrome tries it out | Chrome's release of the new interface (`window.toolManager`) | |

## Upkeep

| | Outcome | Closes when | Waits for | Taken by |
|---|---|---|---|---|
| RA-301 | A change that breaks the app in a browser is caught | CI opens the app in a browser: the sample page, pages turned before their pictures have come (each must have its marks), a drawn region, an export, the gallery, with WebGPU in software and without | — | |
| RA-311 | The app works with a screen reader, not only by the rules for one | someone who uses NVDA and someone who uses VoiceOver have opened a page, read it, corrected a line and exported it, and what stopped them is put right | — | |
| RA-307 | The design system has what was made here and knows nothing of ra-atr | these are in `@ui-kit/core`, with their stories and tests: the drop zone, the step track, the tree with rows of one's own, the filter over a distribution, the panes, the one tooltip of an app and the scrolling that leaves the focus alone (`frontend/app/src/lib/ui`), and the styles for high contrast (`frontend/app/src/app.css`). Its appearance menu and its colour picker take their words from the app, and the picker also the colours a person keeps and ready ones that are no single colour; the app has its own of both only for want of that (`shell/AppearanceItems.svelte`, and `look/ColourPicker.svelte` in `packages/page-viewer`) | — | |
| RA-308 | The viewer is one package for all of Riksarkivet's projects | ra-atr and the workbench draw pages with the same package | D-3 | |
| RA-302 | The app is checked as strictly as its packages | `noUncheckedIndexedAccess` is on in `frontend/app/tsconfig.json` (524 errors in 68 files today, a good part of them in tests) | — | |
| RA-303 | The built site and the MCP server carry the licence texts of what is bundled into them | the site's build writes them to a file beside `licences/OpenMDW-1.1.txt`, and the settings menu links to it; `ra-atr-mcp --licences` prints those of the executable | — | |
| RA-309 | The site says what may run on it | the web server sends a content security policy, and the page readers still load and compute under it | — | |
| RA-310 | The image runs without root by itself | `docker run` of the site's image runs as a user of its own on a read-only file system, as the chart already has it | — | |
| RA-304 | The site has no files that nothing uses | `flying-papers.mp4`, `lejonet-bg.jpg` and `head-logo-lion.svg` in `frontend/app/static` (4 MB in every build) and the folder `frontend/public` are gone, or used | the owner's word that they are not needed | |
| RA-305 | Dependabot's open pull requests are settled | those about npm packages are closed, since bun's lock file replaced npm's, and those about GitHub Actions are merged | the branch merged | |
