# Backlog

What we intend to add to ra-atr, and why.

- **[Status](#status):** what is being done now, what was finished lately, and what comes after it.
- **[Next](#next):** what is to be done now, in this order.
- **[Not planned](#not-planned):** what has been decided against, and why.
- **[Decisions](#decisions)** that are the owner's. What waits for one names it (`D-…`).
- **[Planned](#planned):** what is left to do. What helps most comes first.
- **[Not now](#not-now):** what waits for somebody else.
- **[Ideas](#ideas):** what could be built one day. Nothing waits for them, and ra-atr is complete without them.

To take something on, say so under [Status](#status), with the name of your branch. Remove it in the pull request that
finishes it, and name it there under what was finished lately. What you leave out or find on the way becomes a new
entry, with its reason. The numbers of removed entries are not used again: the next one is
RA-475.

## Status

As of 1 January 2027.

**Being done:** RA-449. What comes after it stands under [Next](#next).

**Finished lately** (26 December to 1 January):

- A magnifying glass lies under the pointer when it is asked for (RA-459), and the small picture of the page shows which
  part of it is in view, and moves it (RA-460). The bars and panels look like frosted glass on a faint light.
- Every button with a word on it looks the same, in all bars, windows and panels (RA-462): there were three looks. The large
  table has the magnifying glass as well.
- All pictures of a volume stand side by side, cut out, each with its caption and the way to its page (RA-454). What each shows
  is for a person to say, and a small model suggests it where it is asked to (RA-453). PAGE XML and ALTO keep it.
- **Similar**, below a picture, puts the volume's pictures in the order of how like it they are (RA-464). A
  server of one's own can do it, for computers without a graphics card (RA-465).
- **Find pictures of**, above the pictures of a volume, puts those first that show what is written there, such as a ship
  (RA-455). Of the first 20, 93 % were right in English and 72 % in Swedish, on 1,885 pictures. A picture of one's own
  finds those like it in the same way (RA-466).
- The search page finds pictures in all volumes (RA-467). They are not mixed with the pages that are found: on 1,885 pictures no
  limit told those that fit from those that do not. The cards lost their empty room, and the page itself asks whether the
  model is right about a picture.
- The page has the whole height of its place (RA-468): the buttons for zooming and turning the pages float over its lower edge,
  and a page that is fitted ends above them. The page beside the search has the magnifier and the layers above it too.
- What a search finds has a colour that a person can choose (RA-473), and it is one colour everywhere: on the page, in the
  texts, in the lists and where a word is replaced, where it was blue before.
- A person says in how many columns pictures stand (RA-474), in a volume and on the search page: fewer columns, larger pictures.
  Before, there were as many as fit, and only the pages could be made larger.
- **Attention** is fainter at first, and nothing flickers any more when the pointer passes over the page (RA-469): the whole
  page went dark and bright again with every word.
- The edges of bars, panels, menus, windows and notices have one faint light where the pointer is near (RA-472). Only the menus had
  it. It is moved and never painted anew, so a computer without a graphics card keeps its frames.
- What is found, and replacing, come in softly, and no button moves away from under the pointer (RA-470).
- "Show me how it works" goes on to searching everywhere, replacing and choosing the model (RA-471), and the guide has a page
  about them. They were missing.
- The page stands beside a large table, near enough to be read, and above it only where the table needs the width (RA-463).
  It lay in a low strip above, where a page that stands upright was too small to read.
- Menus and notices are frosted glass, and a menu flows out of its button and back into it. Every place and window was looked
  through: the catalogue no longer says that it is empty when it did not answer, and can be asked again, the themes stand in a menu
  beside the settings, and headings stand on a surface of their own.
- Nothing that stays lies over the pages any more. The page's buttons have a row under the scan, the bar of the selected pages
  one under the gallery, and what belongs to drawing a frame or ordering the regions stands in the tool bar.
- A page of the documentation says what each model in the app was made from and what has been checked, and a test fails when
  a model is changed without it (RA-458, in part). Saga's file can be made again byte for byte, and the weights of the
  readers that were converted are their originals'.
- Word and Markdown have the pictures of a page (RA-452): what is marked as a picture or a chart is cut out of the scan and
  stands where it belongs in the text, above its caption. It can be switched off.
- It is known what the region finder was made from (RA-457): all its weights are those of Riksarkivet's original, and
  `tools/region-finder` shows it again whenever somebody asks.
- The app is crisper, and answers the pointer (RA-451). Bars and panels are calm sheets on the old writing, and what lies over a
  page is glass. One light glides along buttons, menus and lines, buttons give and spring back, and
  menus grow out of their button. It was measured without a graphics card: each movement keeps the frames that it had,
  and going from one place to another went from 35 to 60 a second.
- The examples on the start page are small, so that the question, the field for one's own files and all six are in view at once.
- The text that Riksarkivet has of its own pages is there when a page is opened, and for a whole volume with one button (RA-109).
  It can then be searched, corrected and compared before any model is downloaded. It was tried with a stand-in for the archive's
  server, which cannot be reached from the computer where this is made; the real files are still to be seen in the app.
- PAGE XML, ALTO and hOCR say where each line stands also for the page readers, such as Swemotron-HTR, so that Transkribus and
  eScriptorium have lines to work with. The places are estimates from the words that were found on the ink, and each is marked
  as one (D-4).
- A region that a person draws is read better (RA-448). The page readers have learnt from whole pages, and a frame that was cut
  out alone made them guess at its edges: they left lines out, and wrote pieces of the neighbours. In this browser they now see
  a little of the page round the frame, and only what stands inside is kept. An answer in which a model goes on with the same
  few words is ended, which was not noticed when they came in ever new orders.
- Replacing a common word in a large volume stops the window for half as long. With 1,573 places on a thousand pages it was
  1.6 seconds, and is 0.8; taking it back was 1.4, and is 0.65.
- The search by meaning uses the Swedish model Saga where the computer has a graphics card (RA-447). Of 42 questions it puts the
  right passage first for 18, and among the first ten for 34; the small model did so for 14 and 32. The small one stays for
  computers without a card, where Saga takes a second a passage. On a card it takes a hundredth, so that large volumes are
  made ready there as well (RA-440).
- The page readers run on graphics cards with little memory (RA-219): where less than 6 GB is free, they give memory back as
  soon as they are done with it. On many pages in a row they took 3.6 GB on a slow card, where 2.5 was written here, and a card
  that had just enough ran full on the first page. Now it is 2.4 GB, and the text is the same. The packs of 4 and 8 bits were
  tried and left: 8 bits took as much memory, and changed the text of more pages.
- A page that was found only for a word that looks like the one that was typed says so (RA-433), and comes last where one word
  was typed. Measured on 554 misread words: no limit tells them from other words. "Mätharen" is one letter from "metal".
- The text beside a page and the gallery are easier to change (RA-430): tables, tags, the order of regions, and the gallery's
  counting stand in files of their own. The library stays one file, for all of it shares what is saved. The buttons that are on
  or off stay as they are, for they are five different things.
- A person is told when the boxes that a general model gave lie beside the writing (RA-238). They are wrong in another way on
  each page, so the app cannot put them right by itself.
- Each release publishes its container by itself, for both kinds of processor (RA-434).
- A medieval letter from Riksarkivet's register is read as the one page that it is (RA-421). Of 61, one was left out as a
  cover and three were cut in two.
- A cut can lean with the book, and a loose leaf is kept by its own corners, for one scan or for all that are selected
  (RA-116).
- The line models find text that they passed over before (RA-436). The lines are looked for on the whole page and no longer only
  in the regions, by a newer and smaller model of Riksarkivet's: 42 MB instead of 239.
- Two columns side by side are read one after the other by the line models too, also beneath a heading.
- Swedish Lion 2024 and 2026 write about an eighth fewer characters wrong: they are no longer shown what stands above and
  below a line.
- Every model has a known origin, a licence and a fixed version (RA-205), and "Read with" says which licence (RA-145).
- On a Mac the app waits for a slow server: tried with one that said nothing for 75 seconds (RA-160).
- The desktop app reads the scans of a folder as they come into it, and puts the text of each beside it (RA-178). It ends
  when the app is closed.
- If the page's process ends on Windows, the desktop app loads the page again, as on Linux and macOS. Without WebView2 a
  window of the system's says so and where to get it, which Tauri does since 2.13 (RA-428).
- The desktop app carries the licences of its Rust packages (RA-445).
- The desktop app opens a large folder on a slow drive without the window standing still, and the page can no longer write
  to a file that was opened (RA-429). With 2 ms for each question to the drive, 12,000 files are listed in 1.6 seconds.
- A double click on a saved volume opens it in the desktop app (RA-136).
- A scan from an archive that broke off on its way is asked for again, also in the desktop app on Linux, where the browser
  does not tell (RA-161).
- A word that is cut over two lines is replaced in both when it is replaced in the whole volume (RA-187), and both are
  shown before.
- A transcription in plain text gets its places from what a model has read of the same page (RA-156): a press on a word that
  somebody typed shows where it stands on the scan.
- Notes in the margin whose lines the model wrote in between those of the text are regions of their own (RA-231), before
  or after the paragraph that they belong to. A region can be joined with the one before it.
- A part beside other text that the model passed over, such as a note in the margin or one of two columns, is read by itself
  and put where it belongs (RA-241). Before, only a gap in the page's height was noticed. On a page with several
  regions, what a second reading gained is there now too: it was counted and not shown.
- A page on which the model passed over a part is read once more by itself, smaller, and the fuller text is taken (RA-214).
  Beside it stands how many words came of it.
- A word that a model always gets wrong is replaced in every text that is read from then on (RA-144). The list is in the
  settings, with its switch, and each page says how many lines it was done in and takes it back.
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
  a file in the settings menu (RA-303).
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
- "Show me how it works" leads through the example letter in the app itself, in ten small steps. It begins only when it is asked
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

Why, and when each is done, stands under [Planned](#planned).

1. **RA-449:** handwritten tables are not missed.
2. **RA-456:** seals, stamps and drawings are found by themselves, also among handwriting.
3. **RA-461:** a reading takes no more of the graphics card than the app says.

## Not planned

- **Thirty-three entries that nobody missed.** The owner went through the whole backlog on 1 January 2027 and took them out, for
  they help few people or gain little: among them more for the line models, a try with a screen reader, blacking out personal
  data, text from right to left, and the shared packages (D-3, D-7 and D-9). What each said is in this file's history up to
  `3045154`. Their numbers: RA-117, RA-118, RA-119, RA-120, RA-134, RA-141, RA-148, RA-153, RA-169, RA-174, RA-181,
  RA-206, RA-212, RA-213, RA-217, RA-220, RA-221, RA-222, RA-224, RA-225, RA-228, RA-229, RA-230, RA-237, RA-239,
  RA-302, RA-307, RA-308, RA-311, RA-420, RA-423, RA-426, RA-450.
- **Accounts, storage on a server of ours, and several people in one volume at the same time.** Decided on 23 December
  2026: ra-atr keeps nothing outside the person's own computer, and no server of its own holds volumes or a queue. So it
  stays light enough to be a static site, a desktop app and a Hugging Face Space.
  [The architecture](docs/architecture/index.md#no-server-of-its-own) says how a person gets along without such a server.
- **Telling a person when repeated text was left out (RA-215).** Looked at on 31 December 2026: only a block is dropped that
  lies on the same place as an earlier one and has its words, or whose lines are copied from the block it lies over. That is
  the same ink read twice, so nothing of the page is lost. A page whose reading ran in a circle says already that it was
  read in part.
- **Leaving out lines that the model wrote twice within a region (RA-446).** Looked at on 31 December 2026: of 331 pages one
  had it, a crowded ledger. Five others looked the same to a rule and nearly all of them were right as they are: the same
  people summoned on another day, or the same offence with another person's fine. The rule would have taken real text away.
- **Reading faster on the processor (RA-240).** Measured on 31 December 2026 in the browser with three threads. Of the 84
  seconds for a letter of 17 lines, the picture's encoder takes about 65, in each of the three forms that the model is
  published in. The newer form with the drafter gave the same text in 71 seconds, and ran out of memory at the first try. With
  a smaller picture the encoder is faster in proportion, but at two thirds of today's size about twice as many characters
  were wrong, also on pages with few and large lines. Not tried: a runtime that is built for newer processor instructions.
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
| D-13 | Does ra-atr keep the look that it shares with Riksarkivet's other apps, or does it get another? | **It keeps the shared look** (decided on 30 December 2026). Others were built and shown beside it. What makes the app better is finish and not another style: parts that are alike everywhere, a crisp feel, and motion where it says something. On 1 January 2027 surfaces of glass and small movements came on top of it (RA-451); colours, type, sizes and corners stay as they were | RA-182 |
| D-12 | May the version that the documentation describes go to Riksarkivet's public Space? | **Yes, once the owner has tried it in a private Space** (decided on 29 December 2026). The guide goes with it: its first page leads there. [The Space](https://huggingface.co/spaces/Riksarkivet/ra-atr) has the version of 15 December 2026, which looks different. Until then nobody can use the new version without building it. `make deploy` fills the Space | — |
| D-4 | May ALTO and PAGE hold the places of lines from a page reader, as a PDF does for its search? | **Yes, marked as estimates** (decided on 1 January 2027). Transkribus and eScriptorium work line by line, and a page from Swemotron-HTR came to them without any lines. The places of single words stay out: in handwriting only 482 of them have been measured | — |

## Planned

| | What | Why | Done when |
|---|---|---|---|
| RA-449 | A table is not missed | Swemotron-HTR often writes a handwritten table as plain text, or stops before it. Whoever wants the figures then has to notice it and ask for the table by hand. Looked into on 1 January 2027: hardly any of the pages that it learned from has a table, so the model has to learn it | On the judged pages clearly fewer tables are missed, and no page without a table gets one. Tables with many columns come out right more often as well: today about 30 % of the cells of those with eight and more stand beside the right one |
| RA-456 | Seals, stamps and drawings are found by themselves | The page readers mark pictures on printed pages, and hardly any among handwriting | A small model of our own finds them, trained on open data and on pages that a model marked and a person checked. It is measured on pages that it never saw |
| RA-461 | A reading takes no more of the graphics card than the app says | On 1 January one printed page took more than 9 GB of a card with much room, where the model window says 3 to 6 GB. Who has other programs on the card plans by that figure | The cause is known, and the figure holds on a card with much room as on one with little |
| RA-458 | Each model can be made again | Whoever wants to trust, mend or train a model has to know what it learned from, with which program, and how well it does. [Where the Models Come From](docs/architecture/provenance.md) says it for every model in the app, and what is not known | What stands there as not known is filled in: the last training step and the ONNX command of Swemotron-HTR, and a run in MLflow for the network of empty pages. A model's page on Hugging Face names its run |
| RA-438 | The browser tests never fail by themselves | On 30 December three failed once each in Chromium, while an image was built on the same computer: a button was "not stable" for ten seconds, a format in the export window was "outside of the viewport", and a file of the app could not be fetched. Each passed when it was run again, 74 of 74. Starting and stopping containers beside them does not bring it back. On 1 January two did in Firefox, both on pages that were slow to open while four browsers ran at once; 30 of 30 passed alone | The cause is seen, and is mended in the app or in the tests |
| RA-146 | Search all titles in the archive at once | The archive can be looked through by subject and time, one list at a time. Whoever knows a word of the title still has to know which list it is in | Words in the start page's field for the archive find volumes in its catalogue, those with pictures first, without a search server of our own. The picture server has no such search. The catalogue has one, and answers, but does not let a browser of another site read the answer (tried on 1 January 2027). **Waits for Riksarkivet**, who would have to send `Access-Control-Allow-Origin` with it |

## Not now

They are wanted, and wait for somebody or something outside this repository.

| | What | Why | Done when |
|---|---|---|---|
| RA-442 | Open the desktop app without a warning | Nobody's certificate is on the installers. macOS and Windows warn, and Windows 11 with Smart App Control does not let the app start | The release signs the installers for macOS and Windows where the keys are in the repository's settings. Riksarkivet has to order both certificates: only the organisation can |
| RA-111 | Read with the graphics card in the desktop app | On the processor a page takes minutes, on a graphics card seconds. On Mac and Windows nobody has tried it with one, for GitHub's computers have none | On a Mac with macOS 26 and on Windows, Swemotron-HTR and Nemotron read a page with WebGPU in the installed app. It takes somebody with a Mac and somebody with Windows: `tools/desktop-trial` has tried the rest |
| RA-186 | Try Claude with a real key | It has only read against a stand-in. What a page costs is reckoned from prices, and nobody knows how well it reads old handwriting or whether its boxes sit right | It has read the example pages and the pages that the other models were measured on. The guide says what it got right, where its boxes sat, and what a page did cost. **Waits for a key, and a yes to what it costs** |
| RA-305 | The updates that wait are in, or are turned down | One is left | TypeScript 7 checks the app without a fault, but SvelteKit asks it for the settings in a way that only works under Node: Bun does not give a child process's pipe by its number ([oven-sh/bun#39747](https://github.com/oven-sh/bun/issues/39747)). It comes in once Bun does. It needs `@sveltejs/ts-content-mapper` beside it |

## Ideas

Not begun, and not promised.

| | What | Why | Done when |
|---|---|---|---|
| RA-175 | A person can leave a note at a line or a page | A doubt or a find cannot be written down where it belongs | The note is in the saved volume and in TEI, and the gallery shows which pages have one |
| RA-176 | Letters that no keyboard has can be written | `ſ`, `ꝑ` and `ā` have to be copied from somewhere else | The field for a line offers such letters, and those that a person adds |
| RA-177 | ra-atr finds where a new document begins in a volume | A volume often holds many letters or cases, and the gallery shows nothing but pages | The gallery shows the pages of each together, and a person can move where one begins |
| RA-171 | A table is filled in from the text | Whoever looks for facts in a volume picks them out of its text by hand. A person would name columns, such as name, date and parish, and fill in one row, and a book of deaths became a table with a row for each person. The models in the browser cannot do it, and nobody has measured how often one on a server is wrong | Claude or a general model fills in a row for each entry. Each cell leads to its place on the page, and a value that is not in the text is marked. It is written in TypeScript after the example of [LangExtract](https://github.com/google/langextract), whose library is Python and too large |
| RA-143 | Have a folder or a volume read by a script | For thousands of pages, or for work that runs every night, a window is in the way | A command takes a folder, an image ID or a reference code, asks a model server, and writes the files of any export format. The MCP server that was taken out had all but the command: `git show b1784cd:frontend/packages/mcp/README.md` |
| RA-105 | Any volume and command is reached by typing | Whoever works with the keyboard has to go by way of the menus | Ctrl+K or Cmd+K opens a search over both |
| RA-227 | Swemotron-HTR and Nemotron write faster in the browser | Of the 25 ms of a round, their drafter takes 15. Its graph hands the graphics card 323 pieces of work, at 0.03 ms each | It hands over fewer, with the same text. Counted by hand, 126 of them would go if attention, the turning of positions and the grouped convolutions were one operation each, where ONNX Runtime has them for WebGPU: about 15 % faster. Running from recorded commands (`enableGraphCapture`) could save more, and needs the model exported anew with sizes that never change |
