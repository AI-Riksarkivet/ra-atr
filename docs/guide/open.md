# Open Pages

Pages come into ra-atr in seven ways:

- **From your computer.** Drop pictures, a PDF or a folder anywhere in the app. On the start page you can also choose them
  with a button, or paste a copied picture. JPEG, PNG, WebP, TIFF and PDF can be opened.
- **From Riksarkivet.** Press **From an archive or library** and type a reference code, an image ID such as `R0001203`, or
  the address of a page in the archive's image viewer. What you have copied there can be pasted on the start page without
  pressing anything first. If you have none of that, [look through the archive](#look-through-riksarkivet).
- **From another library.** The same field takes the address of a volume's IIIF manifest
  ([below](#a-volume-from-another-library)).
- **A ZIP file.** It opens as the folder would that it holds, so you need not unpack it. See
  [below](#a-zip-file) what to do when one does not open.
- **With their transcriptions.** If the folder or the ZIP file also holds the text of its pages, they open with it
  ([Import a transcription](import.md)). It can hold [a list of what the pictures are](#a-list-of-what-the-pictures-are), too.
- **A saved volume.** A file that ends with `.ra-atr` opens as the volume that it was
  ([Take a volume along](volumes.md#take-a-volume-along)). With the desktop app installed, a double click on the file
  opens it.
- **Examples.** Eight pages that are read already, to look round in. If you have removed them, a button brings them back.

![The start page. Under the question "What do you want to read?" is a field to drop pictures on, and below it are three volumes. On the first stands "Go on where you were"](../images/start-again.webp){ width="1080" height="680" loading=lazy }
/// caption
The start page. The volume that you were in last comes first
///

What you open together is a *volume*, and a PDF or TIFF of several pages is one by itself. It is called as its folder is,
or as its files are: `Letters 01.jpg` to `Letters 12.jpg` become `Letters 01–12`. **Rename** in the menu beside its name
gives it another one. A damaged picture among the others keeps its place and its number, and its page says that it cannot
be shown.

The start page shows the volumes that you had open last. **Go on where you were** opens the page that you were at, and a
volume's name leads to all of its pages. From anywhere, the lion at the top left brings you back to the start page, and
**Volumes** beside it shows every volume that you have opened.

![Every volume as a card, under the heading "Your volumes". At the top, "Volumes" has a line under it, and at the right is the button "Open more"](../images/start-volumes.webp){ width="1080" height="680" loading=lazy }
/// caption
**Volumes**: everything that you have opened. The line under a name at the top says where you are
///

## Look through Riksarkivet

You need no reference code to find a volume. On the start page, press **From an archive or library** and then
**Look through Riksarkivet**. The archive is sorted in two ways: by **Subject**, such as crime and punishment or emigration,
and by **Time**, down to a single year.

1. Press a row with a folder to see what is in it. The way that you came stands above the list, and each step of it leads
   back.
2. In a long list, type a word or a year in **Search in this list**. It searches the list that you see, not the whole
   archive.
3. Press a row with a book. ra-atr says which volume it is and how many pages it has, and asks how many of them you want.

![A list of volumes from Riksarkivet. Above the list stands the way to it: Riksarkivet, subject, crime and punishment, legal records of the mines. Each row has a volume's number, its years and its image ID](../images/look-through.webp){ width="782" height="445" loading=lazy }

The list shows what Riksarkivet has published pictures of. Most names in it are in Swedish.

## Text that Riksarkivet has already

Riksarkivet has had a program read some of its volumes. In such a volume you can often begin without a model:

- **When you open a page**, ra-atr fetches Riksarkivet's text for it, and the next page's in advance. It stands beside the
  page under the name **Riksarkivet's text**.
- **To search the whole volume**, press **Fetch Riksarkivet's text** in the gallery. You can go on working meanwhile, and
  stop it in the notice.

The button is there only when the archive says that the volume has a text.

![The gallery of a volume from 1676. Beside the button "Read 644 pages" stands "Fetch Riksarkivet's text", and a note below it says that a program has read these pages](../images/archive-text.webp){ width="1080" height="641" loading=lazy }

A program wrote the text, so it has errors in it. You can correct it like any other, or read the page with a model of your
choice: both texts are then kept, and you can [compare them](compare.md).

If the archive's server does not answer, the page says so and has a button to **try again**. A volume that you opened in an
earlier version of ra-atr does not get these texts: remove it and open it again, after you have saved any corrections.

## A volume from another library

Many libraries, archives and museums publish their scans in a common form that is called *IIIF* (say "triple-eye-eff"). Each
volume then has a *manifest*: a file that lists its pages. With its address, ra-atr opens the volume without your having to
download any pictures.

1. Find the volume on the library's own page, and look for a link that is called **IIIF** or **IIIF manifest**, often beside
   **Share** or **Download**. Copy its address. Do not open it: it shows only code.
2. On the start page, press **From an archive or library**, paste the address, and press **Open**.

You can try it with a letter on parchment from 1423, at Riksarkivet:

``` text
https://lbiiif.riksarkivet.se/sdhk!20000/manifest
```

![A page of parchment with six seals hanging from it. Beside "Page 1" at the top a small window is open, with the page's name, its size in pixels, the licence and a link to the manifest](../images/open-library.webp){ width="1080" height="680" loading=lazy }
/// caption
The letter from 1423. The button beside the page's name says where the picture is from
///

The volume has the title that the library gave it, and its pages have the library's names, such as "f. 12r". Everything else
works as with your own pages. Only your text is kept on your computer; the pictures are fetched from the library when you
look at them, so you need to be online.

**What may be done with the pictures** differs between libraries. Press the button with an *i* beside the name of the
volume or page: there is the licence, and what the library wants to be named as. If it says nothing, ask the library before
you publish the pictures.

**To send somebody a link** to the volume, or to one of its pages, copy the address at the top of your browser while it is
open. The address of the manifest is in it. Whoever follows the link first sees which site the volume is from, and nothing
is fetched from there before they press **Open the volume**. The link leads to the pictures. Your text and corrections
stay with you: [save the volume as a file](volumes.md#take-a-volume-along) to send those. The desktop app shows no
address to copy.

!!! note "If the library does not answer"

    Some libraries do not let other web pages fetch their pictures. ra-atr cannot change that, and says so. Download the
    pictures or a PDF from the library's own page instead, and open the files.

## Only some of the pages

A volume can hold many hundred pages, of which you may need ten. When ra-atr has found a volume of more than ten pages, at
Riksarkivet or at another library, it therefore asks how much of it you want:

- **Open all pages** opens the whole volume. Press ++enter++ for the same.
- **Choose pages** shows a small picture of each page. Press those that you want, or write their numbers: `12–40, 55` is the
  pages 12 to 40 and page 55.
- **Cancel** opens nothing.

![A volume of 638 pages has been found. In the field "Pages" stands 12–15, 18, and below it these pages are marked in blue among the small pictures. Below them it says that a scan of two pages is cut in two, and the button says "Open 5 pages"](../images/choose-pages.webp){ width="750" height="601" loading=lazy }
/// caption
What you write and what you press is the same: the pages in blue are those in the field
///

The pages keep the numbers that they have in the volume.

**To add more of them later**, open the menu beside the volume's name and press **Add pages**. ra-atr asks the archive or
library for the volume once more and shows the pages that are not open yet. Choose among them in the same way, or add all
that are left. The pages that you have already, and their text, stay as they are.

Many archives have an open book as one picture. ra-atr cuts it into its two pages, and both keep the number of the scan:
12 left and 12 right. Five scans that you choose can therefore become ten pages. The gallery says how many were cut, and
[you can switch it off there](#openings-covers-empty-pages-and-pages-on-their-side).

No picture is fetched before you choose. In a volume that is open, the small pictures come as you scroll to them, and a
whole picture only when you open or read its page.

## How long a volume is kept

A volume stays in this browser with its text and your corrections until you remove it, and is the same in every window
that you have ra-atr open in. The menu beside its name says where it is kept. A browser can also clear it by itself:
when the disk is full, and Safari after a week without a visit. [Save a volume as a
file](volumes.md#take-a-volume-along) if it has to last.

## PDF and TIFF

A PDF or TIFF stays one file, however many pages it has, and each page is drawn when it is needed. A folder of them is one
volume, with all their pages one after the other.

- **Text that a PDF holds already** comes with it, each line at its place. Many scanned PDFs have such text, so that they
  can be searched. In a large PDF it takes some seconds until all of it is there, and a notice then says on how many pages
  it is. You can search, correct and export it as any other text.
- Such a text is called by the file, as in "brev.pdf (the PDF's own text)". Another program has made it, and handwriting is
  often wrong in it. Press **Read again** to have the page read by a model. The PDF's text is kept, and you can
  [compare](compare.md) the two.
- A PDF does not say what a table is: its cells come as many small regions. **Read again** gives you the table as one.
- A page without text, or with nothing but signs that make no sense, opens as a picture, to be read as usual.
- A PDF that asks for a password has to be saved without one first.
- A damaged PDF is searched for its pages, which can take a while for a large one. A notice says that it is still being
  opened.
- Some rare kinds of TIFF cannot be shown, such as those with colours in Lab or with JPEGs of the oldest kind. Their page
  says so. Save them as JPEG or PNG.

## A ZIP file

Programs such as Transkribus give you a whole volume as one ZIP file. Drop it on the window, or choose it with **Choose
files**. Its pictures become a volume, and [the transcriptions](import.md) in it go to their pages. The volume is called as
the folder in the ZIP file is, or as the ZIP file itself.

- Pictures, PDFs, transcriptions and saved volumes in it are opened. A notice tells of files of another kind. A ZIP file
  inside another one is not opened: unpack the outer one first.
- If it is locked with a password, or packed in a rare way, ra-atr says so. Unpack it on your computer then, and open the
  folder.
- Damaged files in it are named, and the others open.

## A list of what the pictures are

Do you have a list of your scans, with their titles, dates or reference codes? Save it from Excel or another program as
CSV, put it in the folder with the pictures, and open the folder. Or choose the pictures and the list together. ra-atr then
shows what each picture is:

| Filename | Title | Date | Reference code |
| --- | --- | --- | --- |
| 0001.jpg | Letter to her sister | March 1882 | A:1 |
| 0002.jpg | Receipt | 1883 | A:2 |

- **Where you see it.** The title stands below the picture in the gallery, in the place of the file's name, and the search
  there finds it. The button with an *i* beside a page's name shows all three.
- **Where it goes.** It is kept with the volume, also when you [save that as a file](volumes.md#take-a-volume-along). It
  stands in TEI and PAGE XML when you [export](export.md#the-other-formats), and the reference code in ALTO.
- **The first row names the columns**, in English or Swedish: *File*, *Filename*, *Fil* or *Bild*; *Title*, *Titel* or
  *Rubrik*; *Date*, *Datum*, *Datering* or *Year*; *Reference code*, *Referenskod*, *Shelfmark* or *Signum*. The column for
  the file and one of the others are enough. Other columns are passed over.
- **The file may stand there without its ending**: `0001` is `0001.jpg`, too. The name of a PDF counts for all its pages.
- **A notice says how many pages are described.** If it says that the list was left out, look at the names in its first row,
  and at how the files are written.

The list can also be a JSON file, with the same names.

**If you find the list later**, or have corrected it, open the volume and drop the list on it. The new titles, dates and
reference codes take the place of the former ones. **Undo** in the notice takes that back.

## Openings, covers, empty pages and pages on their side

Every scan is looked at first. An opening is cut into its two pages, a page that lies on its side is turned, and a cover
or a film card is marked as one and left out when the volume is read. So is a page with nothing written on it: it is marked
**Empty**, and the reading goes faster without it. The gallery says how many scans were cut and turned. Click there to
switch any of this off.

A page can be marked as empty that has a single faint word on it. Set the gallery's filter to **Empty** to look such pages
through, and read one all the same with **Read the page** beside it.

A letter from Riksarkivet's register of medieval letters (SDHK) is always taken for one page. With its seals, on a black
ground, it can look like a cover or an open book.

To do it by hand, open **Picture** above a page, or press the button on a scan in the gallery:

- **Cut at the gutter** is for a scan of an open book. The gutter is the fold in the middle. Cut there, the scan becomes
  two pages, and each is read by itself. If the book lay askew, pull the upper or the lower end of the line until it
  follows the fold.
- **Crop** keeps what is inside a frame. The rest is not shown and not read. For a loose leaf that lies askew, choose
  **Free corners** and pull each corner to the leaf's own.
- **Turn** is for a page that lies on its side or is upside down.

++c++ opens the same window. Your files stay as they are.

![A scan of an open book with a blue line along the fold. At the right the two pages that come of it](../images/cut.webp){ width="1080" height="680" loading=lazy }
/// caption
The blue line is where the scan is cut. Pull it to the fold, and the two pages below at the right follow
///

![A scan of a single leaf on a black ground. A blue line with four squares goes round the leaf, which is not quite straight](../images/crop-corners.webp){ width="1080" height="680" loading=lazy }
/// caption
**Free corners** follow a leaf that is not straight. The small squares between the corners make more of them, for a torn
edge
///

### Several scans at once

A volume is often photographed in one way, with the same dark edge around every page. You need not crop them one by one:

1. Select the scans in the gallery, with the box in their corner.
2. Press **Cut or crop**, in the bar that comes up below.
3. Set the frame, the cut or the turn on the first of them. A cut that leans, and free corners, are given to all too.
4. Look at the small pictures at the right: they show what comes of each. Press one to see it large.
5. Press **Done**. **Undo** takes it back for all of them.

![Three scans that are cropped with one frame. The first is shown large with the frame on it, and the three stand as small pictures at the right](../images/cut-several.webp){ width="1080" height="680" loading=lazy }
/// caption
One frame for all three. The small pictures at the right show what is left of each
///
