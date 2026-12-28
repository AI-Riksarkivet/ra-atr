# Using ra-atr

Open a picture of a page, let a model read it, and check the text beside it. The pages stay on your computer unless you
connect a server.

![A window with a strip of small pages, a page of handwriting and its text beside each other. Numbers from 1 to 8 stand at its parts](../images/overview.webp){ width="1080" height="680" loading=lazy }
/// caption
A page that has been read. This is page 2 of the examples that come with the app
///

1. **The way back.** *Volumes* leads to everything you have opened, and the volume's name to its
   [gallery](#work-on-a-whole-volume).
2. **The model** that reads, on this computer or on a server. Press it to [choose another](#choose-what-reads).
3. **What is drawn on the page**, and [in which colours](#see-where-it-stands).
4. **[Read](#read)** this page, or all of them.
5. **[Export](#export)** the text.
6. **The other pages** of the volume. A green dot stands for a page that has been read.
7. **The page.** The line that the pointer is on in the text is marked in it.
8. **The text**, under the name of the model that has read it, with [how sure it was](#check-and-correct) of each line.
   You can [search](#search-the-text) and filter it, and [compare it](#compare-two-texts-of-a-page) with other texts of
   the page.

## Open pages

- **From your computer.** Drop pictures, a PDF or a folder anywhere in the app. On the start page you can also click to
  choose them, or paste a copied picture. JPEG, PNG, WebP, TIFF and PDF can be opened.
- **From Riksarkivet.** Type a reference code, an image ID such as `R0001203`, or the address of a page in the archive's
  image viewer.
- **With their transcriptions.** If the folder also holds the text of its pages, they open with it
  ([Import a transcription](#import-a-transcription)).
- **A saved volume.** A file that ends with `.ra-atr` opens as the volume that it was
  ([Take a volume along](#take-a-volume-along)).
- **Examples.** Eight pages that are read already, to look round in. If you have removed them, a button brings them back.

![The start page: a field to drop pictures on, a field for a reference code, and the volume "Examples"](../images/start.webp){ width="1080" height="420" loading=lazy }
/// caption
The start page. What you open is added to the volumes
///

What you open together is a *volume*, and a PDF or TIFF of several pages is one by itself. The start page shows all
volumes, and the path at the top leads back there from any page.

A volume stays in this browser with its text and your corrections until you remove it, and is the same in every window
that you have ra-atr open in. A browser can also clear it by itself: when the disk is full, and Safari after a week without
a visit. [Save a volume as a file](#take-a-volume-along) if it has to last.

### PDF and TIFF

A PDF or TIFF stays one file, however many pages it has, and each page is drawn when it is needed. A folder of them is one
volume, with all their pages one after the other.

- The pages are read as pictures. Text that a PDF holds already is not taken over.
- A PDF that asks for a password has to be saved without one first.
- A damaged PDF is searched for its pages, which can take a while for a large one. A notice says that it is still being
  opened.
- Some rare kinds of TIFF cannot be shown, such as those with colours in Lab or with JPEGs of the oldest kind. Their page
  says so. Save them as JPEG or PNG.

### Openings, covers and pages on their side

Every scan is looked at first. An opening is cut into its two pages, a page that lies on its side is turned, and a cover
or a film card is marked as one and left out when the volume is read. The gallery says how many scans were cut and turned.
Click there to switch any of this off.

To do it by hand, press ++c++ on a page, or the button on a scan in the gallery: move the cut, turn the scan, or keep only
a part of it. Your files stay as they are.

![A scan of an open book with a blue line along the fold. At the right the two pages that come of it](../images/cut.webp){ width="1080" height="680" loading=lazy }
/// caption
The blue line is where the scan is cut. Pull it to the fold, and the two pages below at the right follow
///

## Choose what reads

The button at the top right names the model that reads, shows whether it runs on this computer or on a server, and opens
the choice. While a page is being read, no other model can be chosen: wait until it is done, or press **Stop the
reading** there.

![The window "Read with". Under "Swedish handwriting", "Printed and typed pages" and "Medieval manuscripts" stand the models, each with the time for a page, the size of the download, and a link](../images/read-with.webp){ width="712" height="832" loading=lazy }
/// caption
On a computer with a graphics card. Each model stands under the kind of pages that it reads
///

| Your pages | Model | What you get |
|---|---|---|
| Swedish handwriting, 17th–19th century | [Swemotron-HTR](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr) (recommended) | The whole page in reading order: text, headings, tables |
| The same | [Swedish Lion 2024](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2), [Swedish Lion 2026](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char), [MiniCPM-OCR](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr) | The page line by line, with the exact place of each |
| Printed and typed, in many languages | [Nemotron](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | The whole page in reading order: text, headings, tables, formulas |
| Medieval manuscripts in Latin, French, Spanish and German | [Tridis](https://huggingface.co/magistermilitum/tridis_v2_HTR_historical_manuscripts) | The page line by line, with abbreviations written out in full |

The links lead to the models' own pages, which say who made them, how well they read and what their licences are. In the
window it is **About the model**. **On a server** has the models that the server offers, also
[those of other makers](other-models.md). Some of them do not say where on the page their text stands.

The window tells you first whether the browser can use a graphics card, and for each model how long a page takes on your
computer:

| It says | What to expect |
|---|---|
| **seconds** | The model runs on the graphics card. Chrome and Edge are the fastest |
| **2 min**, for example | It runs on the processor, or on graphics that are built into it. The time is that of an ordinary laptop. Once you have read a page, it is how long that took here |
| **Needs a graphics card** | It does not run here. Nemotron and MiniCPM-OCR need a card that the browser can use (WebGPU) |
| **The computer has little memory** | A model may not run here. While it reads, it takes 4 to 6 GB |

Without a graphics card take Swemotron-HTR too. Swedish Lion 2024 needs less time for a page, but makes about three times as
many mistakes. If you have a card and the browser does not use it, see [On Your Graphics Card](webgpu.md). To let another
computer read, see [A Server That Reads](server.md).

A model is downloaded once, 1.4 to 2.6 GB. Use an ordinary window for that: a private one forgets the model when it is
closed, and Chrome's already after some ten minutes without use. When the app has moved to a new version of a model that
you have, **New version** stands in place of **Downloaded**. You are asked before that is downloaded, and it takes the
place of the one on your computer.

A model that is started holds its 4 to 6 GB of memory, also while it does nothing. When nothing has been read for ten
minutes ra-atr lets it go, so that your other programs can use the memory. It starts again by itself when you read. To
have the memory back at once, press **Free the memory** in the choice. To keep the model started, switch **Free the memory
after reading** off there.

## Read

**Read the page** (++ctrl+enter++) reads the page you see. The arrow beside it has the rest: all pages of the volume, or
**Read with another model** for this page. With a model of other makers on a server it also has
[**Read with another prompt**](other-models.md#change-the-prompt). The text appears while it is written. If Swemotron-HTR
or Nemotron runs on your graphics card, the page also lights up where the model is looking. **Stop** keeps what is written
so far. A page that had a text already gets that one back.

![A letter with a yellow light on three of its lines. Beside it stand the first lines of its text](../images/reading.webp){ width="1080" height="680" loading=lazy }
/// caption
Swemotron-HTR writes the text of a letter. The light lies on what it is reading
///

You can go on working while a volume is read. A server reads up to four of its pages at the same time, this computer one
after another. The top of the window says how far it is, with a **Stop** of its own. A notice tells you when it is done, and
how many pages did not come out whole. If the model fails on the way, **Try again** goes on with all pages that were left.
A server that stops answering is [waited for](#long-readings).

![The gallery of a volume. Some of its pages show their regions and how sure the model was, others a small turning wheel](../images/reading-volume.webp){ width="1080" height="680" loading=lazy }
/// caption
A server reads a volume. The pages that are done show their regions, and a wheel turns at those it is reading
///

To read only a part, press ++r++ and draw a frame round it. On a page that has text already, what is read in the frame
takes the place of the lines in it, and the other lines stay. A server that reads whole pages may not say where each line
stands: there the whole region that the frame lies in is replaced, and ra-atr asks first.

**Read again** gives the page a new text, and keeps the one that was there, with your corrections, so that you can
[compare the two](#compare-two-texts-of-a-page) and go back. If you correct a page while it waits to be read again, it
stays as it is and says so, with a button that reads it anyway. Where you had only parts of a page read, it reads these
again, and **Read the whole page** reads everything.

### Long readings

After the first scans the top of the window also says how long the rest will take. It reckons from the scans that it has
read.

ra-atr keeps the computer awake while it works, as long as its window can be seen. The screen stays on and does not
lock. If it has to lock where you work, switch this off: press the button with the model's name.

Behind other windows ra-atr reads on, but the computer may then go to sleep as it usually does. To hear when it is done,
press the bell :lucide-bell: beside the model's name:

![The top right corner of the window: the model's name, "Reading 4 of 8, less than a minute left", a bell that is on, and a button to stop](../images/bell.webp){ width="542" height="48" loading=lazy }
/// caption
The bell is on. It is there while several pages are read
///

The first time, the browser asks you whether ra-atr may show notifications. If you are in another window when the
reading ends, the computer shows one, and a press on it leads to the pages. You also hear of it when the reading has
waited for five minutes, such as for a server that does not answer. The bell stays on until you press it again.

On huggingface.co the browser lets the app neither keep the computer awake nor show notifications. Open the app in a
window of its own there: press the button with the model's name, and then the one below the switches.

If the server stops answering, ra-atr waits and asks it again by itself: after five seconds, then less and less often, but
at least every five minutes. The pages keep their places, and the reading goes on without a press when the server is back.
So you can restart it, or leave a long reading alone overnight. It is the same when the download of a model breaks off.
If a server hangs without a word, ra-atr takes it for gone after a quarter of an hour.

![The gallery of a volume, of which some pages are read. A notice in the corner says "The server has not answered since", and has the buttons "Try now" and "Read with something else"](../images/away.webp){ width="1080" height="484" loading=lazy }
/// caption
The server was switched off in the middle of a volume. The pages with a blue dot wait for it
///

**Try now** asks at once. Meanwhile you can also connect another server under **Read with something else**, and it goes on
with the pages that are left. If the notice is in your way, close it. The button with the model's name still says what
ra-atr waits for, and a press on it shows the rest.

The pages of a volume from Riksarkivet wait in the same way while the archive sends no pictures. Your own files are read
meanwhile. If the archive has trouble with a single picture, that page is marked **Failed**, and the reading goes on.

Every page is kept as soon as it is read. If you close the window before all are done, ra-atr asks first, and the next
time **Read 312 pages** goes on with the rest. It also asks while it copies pictures that you have opened, or writes a file.

## See where it stands

Point at a line, a word or a cell of a table in the text, and it is shown in the picture. Point in the picture, and it is
shown in the text. The buttons above the picture choose what is drawn all the time:

| | Key | |
|---|---|---|
| **Regions** | ++b++ | The parts of the page |
| **Lines** | ++l++ | Every line, where the model gives them |
| **Words** | ++w++ | A box round every word |
| **Attention** | ++a++ | Where the model looked while it read |
| The eye | ++m++ | Hides all of it |

<div class="grid" markdown>

![The corner of a letter, with one green frame round all of its text](../images/marks-regions.webp){ width="340" height="250" loading=lazy }
/// caption
**Regions**
///

![The same corner, with a green outline round every line](../images/marks-lines.webp){ width="340" height="250" loading=lazy }
/// caption
**Lines**, read by Swedish Lion 2024
///

![The same corner, with a yellow box round every word](../images/marks-words.webp){ width="340" height="250" loading=lazy }
/// caption
**Words**
///

![The same corner, with a soft yellow light on the writing](../images/marks-attention.webp){ width="340" height="250" loading=lazy }
/// caption
**Attention**
///

</div>

The palette beside them sets the colours, and how strong outlines and fills are. The icons under **Filter** beside the
text show the kinds of region on the page, and hide or show each.

![The palette is open: a list of what is drawn, a field of colours, two sliders for outline and fill, and swatches](../images/colours.webp){ width="1080" height="680" loading=lazy }
/// caption
The colours of regions and lines. Each kind of region can have one of its own
///

The wheel zooms at the pointer, dragging moves the page, and two fingers on a trackpad do both. **1:1** shows the picture in
its own size, and the button beside it the whole page.

### Search the text

Type into the field above the text, or press ++slash++. ++enter++ goes from place to place, in the text and in the picture.
A word that is broken at the end of a line is found as one word, and capitals make no difference.

- `kvarn` finds *Kvarnen* too, and old spellings such as *qwarn*.
- `"kvarn"`, in quotation marks, finds only that spelling.
- `kvarn | bro` finds either of the two.
- `kvarn~` finds similar words as well.

Similar words are for a word that you miss: a letter that the model misread hides it from the search. **Look for similar
words too**, below the last place that was found, is the same as typing `~`. It takes in words that differ in one letter,
or in two if the word is long, where the model was not sure and you have not corrected or checked the line. Most of them
are other words. Words of up to three letters have no similar ones.

![The search for "zink~" has found six lines. The words are marked in them and on the page](../images/similar.webp){ width="1080" height="680" loading=lazy }
/// caption
The page says *zink* in line 20 too, but the model read *zing*. Only `zink~` finds it
///

## Check and correct

The words that the model was unsure of are underlined, and a dot marks the lines with such words. The percentages on the
right say how sure it was, its **confidence**: each line has the average of its words, and the region's row above them
that of the whole region, without the lines that you have corrected or checked. Once you have seen to all of them, it
says **checked** there. The confidence is the model's own opinion. It does not say how much is right, and a sure word
can be wrong. Some servers do not send it, and then it is not known.

**Filter** narrows the text down to unsure lines, corrected ones, or kinds of region. It can also go by the confidence
and the length of each line.

![The filter is set to unsure lines. Eight of 17 are left, and their doubtful words are marked on the page](../images/filter.webp){ width="1080" height="680" loading=lazy }
/// caption
Only the lines with words that the model was unsure of. Those words are marked on the page as well
///

To correct a line, double-click it, or choose it and press ++e++. What is written on the page stands right above the
field, with the word that you are at lit in it. Double-click a word, and it is selected: type the right one.
++enter++ saves, ++tab++ saves and takes the next line, ++esc++ leaves it as it was. The check mark says that a line is
right as it is.

![Line 20 is open for correction. Above its field stands a strip of the page with the same line, and the word "zing" is marked in both](../images/correct.webp){ width="1080" height="680" loading=lazy }
/// caption
*zing* was double-clicked. It is selected in the field, and marked in the strip above it and on the page
///

++k++ goes from one unsure line to the next, and marks the one that you leave as right. When the rest of the page is right
as well, choose **Mark the page as checked** below the text, or press ++shift+k++. The page then has a green check mark
beside its number, and the gallery says **Checked** there.

### Tables

A table is shown as a table, and corrected cell by cell: ++tab++ takes the next cell. If the model wrote a table as plain
lines, choose **Read it as a table** in the region's menu or on its frame. It then gives rows and columns, and Undo
brings the lines back. A closely ruled ledger with many narrow columns is still too hard for it.

![A printed page with a table, two paragraphs and a heading, each in a frame of its colour. Beside it the same table with its rows and columns](../images/table.webp){ width="1080" height="680" loading=lazy }
/// caption
A page of this guide in print, read by Nemotron. The pointer is on a cell, and its place on the page is marked
///

**Enlarge**, or ++shift+t++, gives a table the whole window, with the page above it. The page moves along and marks the
cell that you are in. The first row and the first column stay in view where there is room for them.

You write as in a spreadsheet. A letter begins the cell anew, and ++enter++ opens it to be corrected. Then ++enter++
saves and goes down, and ++tab++ saves and goes on along the row. The other [keys](#keys) are listed below.

![A printed table above, and the same table in rows and columns below it. Rows 6 and 7 have a warning sign and end in grey. "Apache 2.0" stands in the first column of row 7, and is marked on the page in the third](../images/table-large.webp){ width="1080" height="680" loading=lazy }
/// caption
For this picture one row was broken in two. The page shows which column *Apache 2.0* belongs in
///

A model that loses its place in a table writes rows with too many cells or too few. Such a row has a warning sign beside
its number, and the cells that it lacks are grey. The arrows beside **2 rows differ** go from one to the next. If more
than a quarter of the rows differ, the button **Enlarge** becomes a warning, **Check the table**. ra-atr only counts the
cells for that: a table without a warning can have mistakes as well.

To put a row in order, click on a cell with the right button, or open **Rows and columns** (:lucide-table-2:) above the
table:

- **Move the rest of the row right** makes room for a cell that was left out, and **left** closes a gap.
- **Join with the row above** makes one row out of two halves. **Start a new row here** does the opposite.
- **Remove the rest of the row** cuts off what a model went on writing.
- Whole rows and columns can be inserted and removed.

![A menu over the table: four entries for the chosen cell, six for row 7 and three for column 1](../images/table-large-menu.webp){ width="399" height="538" loading=lazy }
/// caption
What can be done with the chosen cell, its row and its column. Here **Join with the row above** is the right one
///

Undo takes each step back. ++alt+k++ marks the row as right, and goes on to the next one in doubt.

If most of a table is wrong, **Read the table again** (:lucide-scan-text:) has the model read that part of the page alone.
What comes out can be better or worse, and Undo brings back the table that was there.

**Save the table as CSV** (:lucide-download:) writes a file for a spreadsheet. [Export](#export) does it for all tables of
a volume.

### Regions that are not right

Click on a region's name in the picture, and it gets a frame. Pull an edge or a corner to resize it. The small bar at the
frame moves it, reads it again in its new place, or removes it. With the keyboard, choose **Move or resize** in the
region's menu in the text.

![A small region in the margin of a page has a blue frame with eight grips, and a bar with three buttons](../images/region.webp){ width="1080" height="680" loading=lazy }
/// caption
The note in the margin is a region of its own. Its frame is open to be changed
///

++delete++ removes what is chosen: a region, a line, or what stands in a cell. Undo brings it back.

A line that a line model has found has a frame of its own, and can be changed in the same way.

## Compare two texts of a page

**Compare** (:lucide-columns-2:) above the text, beside **Lines** and **Running text**, shows two texts of a page beside
each other. If the page has been read once, there is only one. Then you choose **Read with another model** there:

![The dialog "Read this page with". "Swedish Lion 2024" is chosen in the list of models, and the button below says "Read with Swedish Lion 2024"](../images/compare-with.webp){ width="712" height="832" loading=lazy }
/// caption
The model that you choose reads the page at once, and stays chosen for the next pages
///

The text that was there is kept as a *version* of the page, and as soon as the model is done, the two stand beside each
other. **Read again** keeps the former text too: a notice says so, and **Compare** in it shows both. A text that you
[import](#import-a-transcription) can be compared in the same way.

![A letter with some of its words marked. Beside it stand its lines in two columns, under "Swedish Lion 2024" and "Swemotron-HTR", with the letters that differ marked in both](../images/compare.webp){ width="1080" height="680" loading=lazy }
/// caption
A letter that Swemotron-HTR had read, read again by Swedish Lion 2024. The new text has the place in line 1 right, the
former one the word "den" in line 10
///

At the left stands the text that is on the page, at the right the other one. Words that differ are marked in both, their
different letters strongest, and on the page as well. Lines that are the same are folded away until you press **Show all
lines**. ++d++ goes to the next line that differs, and ++shift+d++ to the one before.

Above the chosen line stands what is written on the page, which shows who is right:

- The arrow between the two, or ++t++, takes the line of the other text. If the page does not have that line at all, it is
  added.
- The bin removes a line that only the page has.
- ++e++ opens the line of the page, if neither is right.

A green check marks the lines that have become the same, and Undo takes each step back. A blue dot at the end of a line
says that you have corrected it, or taken it from another text. Point at the dot, and it says from which. How many such
lines a text has stands below its name.

**Use this text**, or just **Use** where there is little room, puts the whole other text on the page and keeps the one
that was there in its place.

If the window is narrow, the two texts stand one under the other. Pull the edge between the page and its text to give them
more room, or give them the whole screen.

### On the full screen

++shift+f++, or the button with the two arrows (:lucide-maximize-2:) above the texts, leaves only the comparison on the
screen. Every line that differs now has its piece of the page above it, so that you can judge one after the other on your
way down.

![The two texts fill the window. A strip of handwriting stands above each line that differs. At the left is the whole letter, small, with the same lines marked](../images/compare-full.webp){ width="1080" height="680" loading=lazy }
/// caption
The small page at the left shows where the differences are. The bright part of it is what you see in the list
///

Press on the small page to go to a line. ++arrow-right++ goes on to the next page, and ++esc++ leads back.

Not every model says where on the page its text stands. Nothing can be marked then, so the page itself has half of the
window, to be enlarged and moved as usual.

### All texts of a page

The button above the text names the model that has read it, and opens the list of the page's texts: which model read each
of them and when, how many lines it has, and how many of these you have corrected or checked. If you had given the model a
prompt of your own, that stands there too. You can compare each text with the one on the page, put it there, or remove
it. The last two entries add another text.

![The list says "Swedish Lion 2024, on the page", below it "Swemotron-HTR" with the buttons "Compare" and "Use" and a bin, and last "Read with another model" and "Import a transcription"](../images/compare-texts.webp){ width="456" height="252" loading=lazy }
/// caption
The letter has two texts. The first is the one on the page
///

The versions stay on your computer with the volume, and go along when you [save it as a file](#take-a-volume-along). An
export has the text that is on the page. If a model gives the same text again, no version is added.

## Import a transcription

The text of a page may exist already: made in another program such as Transkribus, or typed by hand. ra-atr takes it as
PAGE XML, ALTO or plain text. You can search, correct and export it like any other text, and compare it with what a model
reads.

- **Together with the pictures.** Open the folder that holds both. The pages open with their text, and nothing has to be
  read. A folder that Transkribus has exported can be opened as it is, once it is unpacked.
- **For a volume that is open.** Drop the files or their folder on the window, or choose **Import transcriptions** in the
  menu beside the volume's name.
- **For one page.** Choose **Import a transcription** beside a page that is not read, or below the
  [list of its texts](#all-texts-of-a-page). The file may have any name then.

Several files find their pages by their names: `0012.xml` goes to the page whose picture is `0012.jpg`. PAGE XML and ALTO
also say in the file which picture they belong to. A notice tells which files fit no page.

![The dialog "Import transcriptions": a field to drop the files or their folder on, and the buttons "Choose a folder" and "Cancel"](../images/transcription-volume.webp){ width="552" height="496" loading=lazy }
/// caption
The dialog for a whole volume
///

A page that has a text already keeps it, and the imported one becomes another [version](#compare-two-texts-of-a-page) of the
page. For the page that you see, the comparison opens at once:

![A letter and its text in two columns, under "Swemotron-HTR" and "letter-1882.txt". Five of the lines differ. A notice says that letter-1882.txt is imported, with a button "Undo"](../images/transcription.webp){ width="1080" height="680" loading=lazy }
/// caption
What Swemotron-HTR read, beside a transcription that was typed from the scan. Five of the letter's 17 lines differ
///

What comes along depends on the kind of file:

| | PAGE XML | ALTO | Plain text |
| --- | --- | --- | --- |
| Where the lines stand on the page | Yes | Yes | No, and "Place not known" stands above the text |
| Regions | Yes | Yes | An empty line begins a new one |
| Tables | Yes | From ra-atr's own files | Lines with a tab between their cells |

- Places of single words are not taken over.
- If the file was made from a picture of another shape, such as a cropped one, the text comes without its places.
- If there are several files for a page, PAGE XML is taken before ALTO, and ALTO before plain text.

## Compare the readings of a volume

**Compare readings**, in the menu beside a volume's name, shows how much each model got wrong: on all pages together, and
on each of them. For that there has to be a text that is right, the *ground truth*. In the field of that name you choose
it:

- **Imported transcriptions** are taken as right. ra-atr cannot tell whether they are. If another program made them and
  nobody has checked them, the figures say how far the two readings differ, not how much is wrong.
- **Pages you have checked.** The model is measured by what it had read there, before your corrections.
- **None, compare with** one of the models. This shows how far the other readings differ from that one. It does not say
  which of them is wrong.

![The window "Compare readings". On two pages Swedish Lion 2024 has 9.5 % wrong characters, Swemotron-HTR 5.9 %. Below, each page has a bar for each of the two](../images/readings.webp){ width="936" height="534" loading=lazy }
/// caption
Two letters that two models have read, measured against transcriptions typed from the scans. Two pages are too few to
choose a model by
///

**Wrong characters** says how many characters are different, missing or extra, for every 100 characters of the ground
truth. This is the character error rate, CER. **Wrong words** is the same for words, the WER. One wrong character makes
the whole word wrong.

- Press a page to see its two texts side by side. The page with the most wrong characters stands first, and the head of
  each column sorts the pages by that column.
- If the models have read different pages, a second block shows the pages that all of them have read. Compare the models
  there.
- If a model has read a page twice, or with different prompts, each reading has a column of its own.
- Lines that stand in another order than in the ground truth are not counted as wrong. If there are any, a switch below
  the table counts them, as the CER usually does.
- Pages of which only a part was read are left out.
- **Save as CSV** writes the figures of every page to a file for a spreadsheet, counted both ways, and with them any prompt
  of your own.

## Work on a whole volume

The **gallery** (++g++) shows every scan with the regions that were found on it. Beneath each stand its number, a mark for
each of its pages (read, checked, not read, failed and so on), and how sure the model was of what it read.

![Six scans with green frames round their text, each with its number and how sure the model was](../images/gallery.webp){ width="1080" height="680" loading=lazy }
/// caption
The gallery of the examples. Scans 2 and 5 are openings, and have a mark for each of their two pages
///

- **Columns.** The button with the small squares holds the number of columns. ++plus++ and ++minus++ change it as well, and
  ++0++ goes back to as many as fit. The regions can be switched off there.
- **Search.** Type a page number, or a word [as on a page](#search-the-text). It is looked for in everything that is
  read and marked on the pictures, and the lines that it stands in are shown beneath.
- **Pick.** Tick pages, or click with ++shift++ for a range, to read or export only those.

![The gallery after a search for "Johansson": one scan is left, with the name marked on it and two lines of text beneath](../images/gallery-search.webp){ width="1080" height="480" loading=lazy }
/// caption
A search in the gallery leaves the pages that have the word
///

On an open page the other pages stand at the left. To jump to one, press ++p++ and type its number, as `212`, or `7 right`
for the right half of an opening. An opening that is still one page is cut when you ask for one of its halves.

### Take a volume along

**Save the whole volume**, in the menu beside a volume's name, writes everything to one file that ends with `.ra-atr`: the
text, your corrections, the [other texts](#all-texts-of-a-page) of each page, how the scans are cut, and the
pictures that you opened. Pictures from Riksarkivet are not in the file; they are fetched from there again. Open it in
ra-atr on any computer, in a browser or in the desktop app, and go on where you were.

![The menu beside the name of a volume: Rename, Import transcriptions, Compare readings, Export, Save the whole volume, Remove from this computer](../images/volume-menu.webp){ width="560" height="340" loading=lazy }
/// caption
The menu beside the volume's name
///

If the volume is open there already, ra-atr says how much is read and corrected in each of the two, and asks before the
one in the file takes the other's place. They are not merged.

The file is an ordinary ZIP archive. The pictures in it can be taken out without ra-atr. If another program is to go on
with the text, export it.

## Export

**Export** writes the page, the picked pages or the whole volume, with your corrections. You see what the file will hold
before you save it.

![The window "Export": at the left the twelve formats, at the right the page as it will be in Word](../images/export.webp){ width="936" height="664" loading=lazy }
/// caption
The formats stand in three groups: to read and write on, for a spreadsheet, and for other programs
///

### Word

You can go on writing in the Word file: its headings and tables are Word's own. The lines of a paragraph end where they
end on the page. In a volume every page begins on a new sheet, under its name. If a table is too wide for an upright
sheet, that sheet lies on its side.

### Excel and CSV

An Excel file has the tables on sheets, and one more sheet with all the lines. If you export several pages, all their
tables stand on one sheet, one below the other, and the first columns say which page and which table a row is from. So the
rows of a whole ledger come into one list, which you can sort, filter and add up.

If you use Excel, take the Excel file and not the CSV. Excel changes what it reads from a CSV file: `12/2` becomes a date,
and [there is no way to turn that off](https://support.microsoft.com/en-us/excel/stop-automatically-changing-numbers-to-dates).
In the Excel file everything stands as it was read. Only whole numbers are stored as numbers. An amount such as `1,50` is
text, because its comma can stand for decimals or for thousands.

The two CSV files are for other programs. **Tables** has the same rows and columns as the sheets with tables. **Lines** has
a row for each line of the text, with its page, its region and how sure the model was. From a model that reads line by line
it has the line's place on the page as well.

### PDF

The PDF has the pictures, with the text hidden in them, so you can search it. A search marks the word itself on the
picture. Where a word stands is the app's estimate, so now and then a mark lies beside its word. No other format holds the
places of single words, because it would state them as facts.

If the picture of a page could not be fetched, the page has its text only, and the window says which pages those are.

### The other formats

- **Plain text** has only the text, line by line. **Markdown** has the headings, lists and tables too.
- **ALTO**, **PAGE XML** and **hOCR** hold the text with its places on the picture. ALTO is for libraries and archives,
  PAGE XML for programs such as Transkribus and eScriptorium, and hOCR is a web page.
- **TEI** is for scholarly editions.
- **JSON** has all that ra-atr knows about a page, for programs of your own.

## When something goes wrong

Where something goes wrong, ra-atr says there what it was and what you can do about it. For what nobody had foreseen, a
notice comes up, and **Show details** in it opens the log.

![A page beside a red box that says "A server is there, but it does not let this app in", what to do, and has two buttons: "Try again" and "Read with something else"](../images/trouble.webp){ width="1080" height="680" loading=lazy }
/// caption
The key was wrong. What to do about it stands where the text would be
///

A browser that runs out of memory closes the app without a word. When you open ra-atr the next time, it says what it was
doing then, and offers another model. What was read is kept.

### Files that are gone

ra-atr copies what you open, and that takes a while for a large folder. If files are moved or their disk is unplugged
before that, a notice says how many could not be copied, and so does the top of the window from then on. The rest of the
volume is there, and can be read.

![The gallery of a volume with six scans. The top of the window says "2 files missing", and a notice says "2 files could not be copied" and has the button "Try again"](../images/lost-files.webp){ width="1080" height="680" loading=lazy }
/// caption
Two of the files were taken away while the volume was being copied
///

Connect the disk again, or put the files back, and press **Try again**.

If you do not, or if ra-atr was closed before every file was copied, the top of the window says the next time how many
files are missing. Press that, and **Choose files** lets you pick them once more, also together with others: ra-atr finds
those that are missing by their names, and puts each back in its place. Until then their pages are left out when the
volume is read.

### The log

**Help**, the question mark at the top right, has the **Log**: what the app has done and what went wrong, in this visit
and in the two before it. It also says how long a model took to start, step by step, and how long each page took: that
tells why reading is slow. It stays on your computer, and **Empty the log** removes it.

![The log, with the latest on top: a page was read, a model was started, a file was opened, the app was opened](../images/log.webp){ width="532" height="480" loading=lazy }
/// caption
A model was started, and has read one page
///

### Report a problem

**Report a problem**, in the same menu, opens an issue on GitHub that is filled in with the version of the app, the browser,
the graphics card, what reads, and the log. You see all of it first, and can leave the log out. It never holds a picture, a
text, the name of a file or an address. Once you have sent it, everyone can read it.

![The dialog "Report a problem": a field for what happened, a list of what goes along, and the button "Go on to GitHub"](../images/report.webp){ width="616" height="652" loading=lazy }
/// caption
Everything that goes along is listed, and nothing is sent before you press the button on GitHub
///

### Usage data

Whoever runs ra-atr for you may want to know how it does, and be sent usage data and errors. A notice tells you so at your
first visit. You can say no there, and later in the settings or the log. [Telemetry](telemetry.md) lists what is sent; it
is never a page, a text or a name.

## Keys

++question++ shows all keys in the app. Every button also says its own when the pointer rests on it, when the keyboard
reaches it, and when a finger is held on it. On a Mac, ++cmd++ takes the place of ++ctrl++. The desktop app has
[a few more](desktop.md#the-window).

| On a page | |
|---|---|
| ++arrow-left++ ++arrow-right++ or ++page-up++ ++page-down++ | The page before, the next one |
| ++p++ | Type the number of a page to go to |
| ++g++ | The gallery |
| ++ctrl+enter++ | Read the page, or read it again |
| ++r++ | Draw a frame round what is to be read |
| ++h++ | The hand: drag moves the page |
| ++c++ | Cut and crop |
| ++f++ | Full screen |
| ++b++ ++l++ ++w++ ++a++ ++m++ | Regions, lines, words, attention, none |
| ++arrow-up++ ++arrow-down++ | The line before, the next one |
| ++e++ | Correct the chosen line |
| ++k++ | On to the next unsure line; the one you leave is right |
| ++shift+k++ | The whole page is right |
| ++delete++ | Remove the chosen region or line, or empty the cell |
| ++ctrl+z++ ++ctrl+shift+z++ | Undo, redo |
| ++slash++ | Search the page; ++enter++ goes to the next find, ++shift+enter++ to the one before |
| ++shift+f++ | Compare two texts of the page on the full screen |
| ++d++ ++shift+d++ | While you compare: the next line that differs, the one before |
| ++t++ | While you compare: take the line of the other text |
| ++esc++ | Put the tool away, then let go of what is chosen |

| In the text | |
|---|---|
| ++arrow-up++ ++arrow-down++ ++home++ ++end++ | From line to line; in a table the column stays |
| ++arrow-right++ ++arrow-left++ | On a region: open or fold it. On a line: from word to word, in a table from cell to cell |
| ++shift+arrow-right++ | In a table: word by word |
| ++enter++ or ++f2++ | Correct the line |

| In an enlarged table | |
|---|---|
| ++shift+t++ | Enlarge the table of the page |
| ++arrow-left++ ++arrow-right++ ++arrow-up++ ++arrow-down++ | The cell beside |
| ++tab++ ++shift+tab++ | The next cell, the one before, past the end of the row too |
| ++home++ ++end++ | The first cell of the row, the last |
| ++ctrl+home++ ++ctrl+end++ | The first cell of the table, the last |
| ++page-up++ ++page-down++ | A screen of rows up, down |
| A letter or a digit | Write the cell anew |
| ++enter++ or ++f2++ | Correct the cell |
| ++delete++ | Empty the cell |
| ++alt+shift+arrow-right++ ++alt+shift+arrow-left++ | Move the rest of the row right, left |
| ++alt+k++ | The row is right, on to the next in doubt |
| ++shift+f10++ or the menu key | What can be done with the cell, its row and its column |
| ++esc++ | Back to the page |

| On the picture | |
|---|---|
| ++plus++ ++minus++ ++0++ ++1++ | Zoom in, out, the whole page, the picture's own size |
| ++arrow-left++ ++arrow-right++ ++arrow-up++ ++arrow-down++ | Move over a page that is larger than its frame, with ++shift++ faster |

| In the gallery | |
|---|---|
| ++plus++ ++minus++ | Larger pictures in fewer columns, smaller ones in more |
| ++0++ | As many columns as fit |

| On a region's frame | |
|---|---|
| ++tab++ | From edge to edge, and to the bar |
| ++arrow-left++ ++arrow-right++ ++arrow-up++ ++arrow-down++ | Move the frame, or the edge, with ++shift++ in larger steps |

| On the edge between two panes | |
|---|---|
| ++arrow-left++ ++arrow-right++ | Move it, with ++shift++ in larger steps |
| ++enter++ | Shut the pane, or open it |
