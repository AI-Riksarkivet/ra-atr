# Export

**Export** writes the page, the selected pages or the whole volume, with your corrections. You see what the file will hold
before you save it. Of several pages you see the first.

![The window "Export": at the left the thirteen formats, at the right the page as it will be in Word, below the switch "Join words cut at the end of a line"](../images/export.webp){ width="936" height="666" loading=lazy }
/// caption
The formats stand in three groups: to read and write on, for a spreadsheet, and for other programs
///

Several pages come in one file. If you switch off **All pages in one file**, or take ALTO or PAGE XML, each page gets a
file of its own, and all of them are saved together in a ZIP file.

## Read and save in one step

You need not wait for a volume to be read before you export it. If some of the pages are unread, the window has the switch
**Read the unread pages first**, with their number. Choose the format and press **Read and save**. The pages are read with
the model that is selected, and the file is saved when they are done. In the desktop app you say at once where the file is
to go.

You can go on working meanwhile, but leave ra-atr open. If you stop the reading, no file is saved, and the pages that were
read keep their text.

![The window "Export" for three pages that nobody has read. At its foot the switch "Read the 3 unread pages first" is on, and the button says "Read and save"](../images/read-and-save.webp){ width="936" height="666" loading=lazy }
/// caption
Three pages that nobody has read yet: they are read, and then the file is saved
///

## Pages that are read in part

If a page was only read in part, because its reading was stopped or broke off, the file has what was read of it. The window
says which pages those are.

In the desktop app you say where to save it, and the notice afterwards says where it is. **Show in folder** on the notice opens
that folder with the file marked. A browser puts the file among its downloads, and has a button of its own there that shows it.

## Words cut at the end of a line

On the page a long word is often cut: one line ends in `un-` or `un¬`, and the next begins with `der`. A search in the
file does not find `under` then. Switch on **Join words cut at the end of a line**, above the preview, and
the file has the word in one piece. In ra-atr the lines stay as they are.

- In **Word**, **plain text** and **Markdown** the whole word stands in the line that it begins in.
- **ALTO** and **TEI** keep the lines of the page, and say of the two parts that they are one word. A program that knows
  the format reads them so.

The switch is there only if the pages have such words and the format can join them. The other formats have each line as it
stands on the page. ra-atr takes a hyphen for a cut only where the next line goes on with a small letter, so that
`Karl-` and `Johan` stay two words. Now and then it joins two words that should have stayed apart, so look the text over if
every letter counts.

## Print

**Print**, at the foot of the window, prints the page that is open: its picture on one sheet, and its text on the next. So
does ++ctrl+p++, without the window. To print several pages at once, save them first, as PDF for the pictures or as Word for
the text.

## Word

You can go on writing in the Word file: its headings and tables are Word's own. The lines of a paragraph end where they
end on the page. In a volume every page begins on a new sheet, under its name. If a table is too wide for an upright
sheet, that sheet lies on its side.

## Excel and CSV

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

## PDF

The PDF has the pictures, with the text hidden in them, so you can search it. A search marks the word itself on the
picture. Where a word stands is the app's estimate, so now and then a mark lies beside its word. No other format holds the
places of single words, because it would state them as facts.

If the picture of a page could not be fetched, the page has its text only, and the window says which pages those are.

## Seals, photographs and maps

If a picture or a chart is marked on a page, **Word** and **Markdown** can have the picture itself:
cut out of the scan, where it belongs in the text, above its caption. In Word it is as wide as on the page. Switch off
**With the pictures on the pages** if you only want the text.

![The export window with a medieval letter in Word. Under the heading stands its seal, cut out of the scan, and below it the caption in italics. Above is the switch "With the pictures on the pages", which is on](../images/export-pictures.webp){ width="672" height="491" loading=lazy }
/// caption
The seal of a medieval letter, in the place that it has in the text
///

Markdown is text and cannot hold a picture. You then get a ZIP file with the text and a folder called `pictures`. Keep the
two together, and the pictures are shown where they belong.

Swemotron-HTR and Nemotron mark pictures on printed pages, and seldom on handwritten ones. Draw a region round a seal
yourself, and choose **Seal** as its [kind](correct.md#what-a-region-is-and-what-is-read-first).

PAGE XML, ALTO and hOCR say where each picture stands and of what kind it is. They do not hold the picture itself.

## The other formats

- **Plain text** has only the text, line by line. **Markdown** has the headings, lists and tables too.
- **ALTO**, **PAGE XML** and **hOCR** hold the text with its places on the picture. ALTO is for libraries and archives,
  PAGE XML for programs such as Transkribus and eScriptorium, and hOCR is a web page. A page that you have
  [imported](import.md) as PAGE XML has its baselines in the file again.

    How exact the places are depends on the model. From one that reads line by line, such as Swedish Lion, each line has
    its own place. Swemotron-HTR and Nemotron only say where each region stands. ra-atr then looks for the words on the
    page by itself, and writes where it thinks that each line is. That is an estimate, and the file says so at each of
    these lines. Look through them in the other program before you train a model on them there. A line whose words
    were not found has no place of its own: in PAGE XML it gets that of its region.

- **TEI** is for scholarly editions. Each region is what TEI calls it: a title or a heading is `head`, a marginal note or a
  footnote is `note` with its place, and a page number, header or footer is `fw`. What a region is, you can
  [change](correct.md) in ra-atr first.
- **JSON** has all that ra-atr knows about a page, for programs of your own.

If you opened the pictures with [a list of what they are](open.md#a-list-of-what-the-pictures-are), the title, the date and
the reference code of each stand in **TEI**, **PAGE XML** and **JSON**. **ALTO** has a place for the reference code alone.

## Training data

A model that reads handwriting becomes better when it is trained on pages that people have put right. **Training data** is
a ZIP file for whoever does that: each line as a small picture, and a list of what stands in each. ra-atr only saves the
file on your computer and sends it to nobody.

Only lines that you have [checked or corrected](correct.md) are in it. If a whole page is right, mark it as checked, and all
of its lines come along. Left out are:

- lines whose place on the page is not known. A model that reads whole pages does not say where each line stands. One that
  reads line by line does, and so does a [transcription](import.md) from Transkribus.
- the rows of tables.

For those who train: the file is an
[imagefolder](https://huggingface.co/docs/datasets/image_dataset#imagefolder) with `metadata.jsonl`, which
`load_dataset("imagefolder", data_files="volume.training.zip")` opens as it is. Each line has its `text` and the `page` that
it is from, so that you can keep some pages for the test.

## Tags

[What you have tagged](tags.md) stands in these formats:

- **TEI** has names and dates as editions mark them: `persName`, `placeName` and `date`. A kind of your own is an `rs` with
  the kind as its `type`.
- **PAGE XML** has them in the way that Transkribus writes its tags. ra-atr reads them from there too, so that you can
  [import](import.md) a page with its tags.
- **Excel**, and **Lines** as CSV, have a column for each kind that you have used, such as `tag: person`, with the names in
  each line.
- **JSON** has them with each line.
