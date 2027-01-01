# Whole Volumes

The **gallery** (++g++) shows every scan with the regions that were found on it. Beneath each stand its number, a mark for
each of its pages (read, checked, not read, failed and so on), and how sure the model was of what it read. A page is marked **Cannot be
shown** if its picture is damaged or its file is gone. It is left out when the volume is read, and
[can come back](trouble.md#pages-that-cannot-be-shown).

![Six scans with green frames round their text, each with its number and how sure the model was](../images/gallery.webp){ width="1080" height="680" loading=lazy }
/// caption
The gallery of the examples. Scans 2 and 5 are openings, and have a mark for each of their two pages
///

- **Columns.** A volume of a few scans is shown with large pictures, all in view, and a long one with as many columns as
  fit. The button with the small squares says how many there are, and changes it. ++plus++ and ++minus++ do so as well,
  and ++0++ leaves it to the app again. The regions can be switched off there.
- **Search.** Type a page number, or a word [as on a page](look.md#search-the-text). It is looked for in everything that is
  read and marked on the pictures, and the lines that it stands in are shown beneath. Titles from
  [a list of what the pictures are](open.md#a-list-of-what-the-pictures-are) are searched, too.
- **Sort.** Have the pages in another order: by confidence, by how many unsure lines are left, by how much text or how
  many regions they have, or by their marginal notes if there are any. [An example](#begin-with-the-pages-that-need-you-most).
- **Filter.** Show only some of the pages: by status, tags, kinds of region, tables to check, confidence, unsure lines, length
  or number of regions. [How it works](#show-only-some-of-the-pages).
- **Select.** Tick pages, or click with ++shift++ for a range, to read or export only those. A bar under the pages says how
  many you have selected, with the buttons for them. Pages stay selected while a search or a filter hides them, and the bar
  says how many of them are hidden.
- **Without a mouse.** The arrow keys go from page to page, ++space++ selects one and ++enter++ opens it. When you come back
  from a page, you go on from it. [Keys](keys.md) has the others.

![The gallery after a search for "Johansson": one scan is left, with the name marked on it and two lines of text beneath](../images/gallery-search.webp){ width="1080" height="480" loading=lazy }
/// caption
A search in the gallery leaves the pages that have the word
///

## Begin with the pages that need you most

You have had two hundred pages read, and time to go through twenty. Press **Sort** above the pages and choose **Unsure
lines**. The page with the most lines left to check comes first, and each page says how many it has.

![The gallery with the menu "Sort" open and "Unsure lines" chosen. The opening with 11 and 12 unsure lines comes first, then a letter with 20](../images/sort-pages.webp){ width="1080" height="680" loading=lazy }
/// caption
The two pages of an opening stay together, and count together: 11 and 12 are more than 20
///

Open the first page, correct it, and go on with the arrows or with ++k++: they follow the gallery's order, and go only
through the pages that it showed, if you have filtered or searched it. Rest the pointer on an arrow to see which page it
leads to. To go by the page numbers again, pick a page in the strip on the left or type its number. The order stays as it
was when you left the gallery, so no page changes its place while you correct.

**Lowest first** and **Highest first** turn the order round. Pages that are not read yet come last either way. Only the
gallery is sorted: the volume, and what you export, stay in the order of the page numbers.

## Show only some of the pages

Press **Filter**, and a column opens beside the pages. The search is at the top of it, and below stands all that the pages
can be chosen by. Each small chart shows how many pages there are of each: a high bar is many pages. Pull the two handles
below it to keep only those between them.

![The gallery with the filter's column on the left: the search, "Status" and "Tags", and four small charts. "Unsure lines" is set to "from 10 lines", and three scans are left](../images/filter-pages.webp){ width="1080" height="680" loading=lazy }
/// caption
Only the pages with ten unsure lines or more. The number on the button says how many filters are on, and the cross beside it
takes them away
///

Everything that you set counts together: **Tags: Person** and **from 10 lines** leaves the pages that have both.

### Find the tables that went wrong

You have had a ledger of three hundred pages read. On some of them the model lost its place in the table, so that sums can
stand in the wrong column. You find those pages without opening the others:

1. Look for the warning sign (:lucide-triangle-alert:) under the pages. It says **Check the table** where there is room, and
   the rest when you point at it: how many cells the rows have, when they do not have the same number.
2. Press **Filter** and tick **Tables to check**. The number beside it says how many pages there are, and only they are shown.
   It is there only if the volume has such a table.

    ![The gallery with "Tables to check" ticked in the filter's column. One page of eight is left, a list of a storehouse. The warning sign below it says: The rows have between 2 and 3 cells](../images/tables-to-check.webp){ width="1080" height="680" loading=lazy }
    /// caption
    One page of eight has a table to check. Point at the sign to see why
    ///

3. Open the first, press **Check the table**, and [put the rows in order](tables.md#put-rows-and-columns-in-order). The arrows
   above the picture lead to the next page that is marked.

The mark goes away when the rows fit together, or when you have marked those that differ as right. ra-atr only counts
cells: a table without the sign can have mistakes as well.

## The pictures of a volume

You look for the one map in a volume of six hundred pages, or want to see all the seals. Press **Pictures**, at the left above
the pages. It is there as soon as a picture is marked on any page.

![Pictures from old newspapers, side by side: portraits, drawings and maps. Above them stand "Pages" and "Pictures", and the button "Accept 19 suggestions". Below each a dashed line asks "Photograph?", "Drawing or print?" or "Map?", with "Yes" and "No"](../images/volume-pictures.webp){ width="1080" height="680" loading=lazy }
/// caption
What the model takes each picture for stands in a dashed line until you have answered
///

Every picture is cut out of its page. Below it stands its caption, if the page has one: it is the text that was read there, and
nothing is made up. **Press a picture** to see it where it stands on the page. With
the button below it you say what it shows: a photograph, a drawing or print, a map, a seal, a stamp. **Kinds**, above, leaves
only those that you want to see. The search and the filter choose the pages that the pictures are taken from.

**Are they too small?** Press the button that says how many columns there are, at the right above them, and choose fewer. ++plus++ and ++minus++ do the
same, and **Auto** goes back to as many as fit.

### Let a model suggest what they show

A model that reads a page mostly says no more than *picture*. In a volume with many, another one can help you:

1. Press **Suggest kinds**. The first time, the model is downloaded: 95 MB. It runs on your computer, and your pictures stay
   there.
2. Look at what it suggests. It says nothing about a picture that it is not sure of.
3. Press **Yes** or **No** below each picture, or **Accept suggestions** for all at once. You can undo that.

Nothing is changed before you have said yes. In a test with 1,885 pictures that it had not seen, it suggested something for
seven in ten, and was right 99.6 % of the time. They came from the same kinds of books and newspapers that it had learned from;
on others it says less, and is wrong more often. The seals that it knows hang from medieval charters, and it has not been
tried on those that are pressed on paper.

The same question stands on the page itself, beside the picture in the text: **Yes** or **No** there is the same answer.

### Find a picture by what it shows

You look for a ship, a map or a coat of arms, and no caption says so. Write it in **Find pictures of**, above the pictures, and
press **Find**. All pictures of the volume are put in a new order: those that fit your words best come first. **Show in page
order** brings the old one back.

![Pictures from old newspapers, sorted after the words "a map": the maps come first. Above them stand the field "Find pictures of", "Those that fit “a map” best come first" and the button "Show in page order"](../images/find-pictures.webp){ width="1080" height="428" loading=lazy }
/// caption
Asked for: a map
///

- **Say what can be seen.** *A portrait of a man* works, a person's name does not: the model knows only what the picture looks
  like. To search in captions, use the field for words in the bar above.
- **Try English too.** It understands Swedish, but not as well. In a test with 1,885 pictures and eight kinds of them, 93 % of
  the first twenty were right when asked for in English, and 72 % in Swedish. Coats of arms and ornaments were the hardest in Swedish.
- **The first is not always right.** Something always comes first, also where the volume has no such picture.

It is the same model as for **Similar**, below, and takes the same time. Words need 32 MB more.

### Find the ones that look alike

You have found one seal, and wonder whether there are more like it. Press **Similar** below the picture. The others are put in
a new order: those most like it come first. **Show in page order** brings them back.

![Pictures from old newspapers: a portrait with a blue edge, and after it other portraits. Above them stands "Those most like the picture on page 2 come first" and the button "Show in page order"](../images/similar-pictures.webp){ width="1080" height="680" loading=lazy }
/// caption
Asked for: the portrait with the blue edge
///

The picture that you have need not be in the volume. Press the picture at the end of the
field (**Search with a picture**), and choose a file: a photograph of a seal that you took in another archive, for example.
Those most like it come first. Your picture is not added to the volume, and is forgotten when you leave the app.

A model has to look at every picture of the volume first. It is downloaded once, 284 MB, and runs on your computer.

- **With a graphics card** it takes a fraction of a second for each picture.
- **Without one** it takes some seconds for each. You see how long is left, and **Stop** gives you an answer from the pictures
  that it has come to.
- **With [a server](../getting-started/server.md#similar-pictures)** of your own, nothing is downloaded, and any computer is fast
  enough. The pictures are sent to that server.

It remembers what it has seen, so the next time is quick. Every picture of the volume is shown, also those that are not alike at
all: the further down, the less like.

Is a picture missing? Models seldom mark seals and drawings among handwriting. Draw a region round it on the page (++r++), and say what it is.

## Replace a word in the whole volume

A model often makes the same mistake again and again, in a name for example. You do not have to correct each place by
itself:

1. Press **Search** at the top of the window, and type the word as the model wrote it: `Johanson`.
2. Press **Replace** beneath the word. Now you see every place of the word in one volume, which you can change under **Volumes**.
   Each place shows the word **in the handwriting**, with a yellow frame round it, and the line that was read below.
3. Write in the field on the left what is to stand there: `Johansson`. Each selected line now shows the old word struck
   out, and the new one in blue beside it.
4. Look through the places. Press one to take its tick away, where the word is right as it is. If you are in doubt, press
   **Show on page**: the whole page opens beside the places, with the word marked. With the keyboard, the arrow keys go
   from place to place, and ++space++ ticks one or takes the tick away.
5. Press **Replace 12 selected**. The button always says how many, and nothing else is changed.

![The search page with "Replace in Examples" on the left, where "zinc" is written. Beside it stand seven strips of handwriting, each with a yellow frame round the word that was found, and the line below. In three of them there is a tick, the old word is struck out, and "zinc" stands beside it in blue. The button says "Replace 3 selected"](../images/replace.webp){ width="1080" height="680" loading=lazy }
/// caption
Every place is shown before anything is changed. Only the lines with a tick will be
///

**Undo**, in the notice or on the left, takes all of it back at once, on every page. So does ++ctrl+z++.

![The same places after the word was replaced: only the places without a tick are left. A notice says "Replaced in 3 places on 2 pages", with the button "Undo"](../images/replace-done.webp){ width="1080" height="680" loading=lazy }
/// caption
Afterwards a notice says what was done. The two arrows on the left go back and forward as well
///

**What is selected to begin with.** The search finds more than the very word: old spellings, similar words, and longer words
that contain it. So only whole words that are spelled as you typed them have a tick at first. With the boxes on
the left you select many at once, or let go of them: **Exact word**, **Other spellings**, **Inside longer words** (a search
for `och` also finds the letters *ok* in *bok*), or **All places**. Point at a box to see some of the words it stands for.
Below them it says how many are selected, or that none is.

Some more things to know:

- **Only the marked letters are changed.** If you search for `Johanson` and choose *Johansons* too, it becomes
  *Johanssons*.
- **Match case** lists only the places with the same capitals as in your search. Tick it to change the name *Berg* and
  leave *berg*, a hill, alone.
- **Capitals follow the place.** If you search for `zing` in small letters, *Zing* becomes *Zink* and *ZING* becomes
  *ZINK*. If you type a capital in the search, the new word stands there just as you write it.
- **Lines that you have marked as right** are shown, but without a tick. It is for you to say that they change.
- **A word that is cut over two lines is replaced in both.** The new word is cut where the old one was: `Mom-` and `mouth`
  become `Mon-` and `mouth`. Both lines are shown before anything is changed, so that you can take the tick away.
- **Some places are left alone**: a word that stands in two cells of a table, one that goes on over three lines, and one
  that the new word cannot be divided for. It says so there. Press **Show on page** and then **Open the page** to correct
  it by hand.
- **A page that is being read is left out**, and it says which on the left. Replace the word there when it is done.
- **[Tags](tags.md) stay on their words**, also when the new word is longer or shorter.
- **The other words of the line stay in doubt** if the model was unsure of them. ++k++ still leads to them.

If you have changed something else on one of the pages since, that page keeps the new word when you press Undo, and
ra-atr says so. Undo on that page then goes back step by step. A page that you have changed in another window of ra-atr
keeps the new word as well, and there you have to correct it by hand. As with every change, the way back is there until
you close ra-atr or load it anew.

**The filter counts here too.** Set **Search in** to **Marginal note**, or **Status** to **Unsure**, and only the places
there are listed.

### Have it done in every new text

If a model always gets a word wrong, you can have it put right as soon as a page has been read. Tick **Also in every text
read from now on** before you press **Replace**. Or write the words yourself: open the settings (the cog at the top right)
and choose **Words replaced in new texts**.

![The window "Words replaced in new texts". At the top is a switch, below it two fields, "The model writes" and "It should be", and the button "Add". The list says that Pehrsson becomes Persson, and Johanson Johansson](../images/own-words.webp){ width="552" height="386" loading=lazy }
/// caption
The list, with the switch that turns it off
///

- **Only whole words are replaced**, and only when they are spelled as in the list. *Pehrssons* stays when the list says
  *Pehrsson*.
- **The page says when it happened**: "Words from your list were replaced in 2 lines". **Take back** gives you what the model
  read.
- **The lines still count as unchecked.** Nobody has looked at them yet, so ra-atr does not take them for your corrections.
- **Texts that you have already stay as they are**, and so do transcriptions that you import.

The list is kept in this browser and holds for all volumes.

## Search in all volumes

You look for a person and do not know which volume names them. Press **Search** at the top of the window and type the name:
ra-atr searches everything that is read, in all of them.

![The search for "Johansson", with "Tags" set to Person: at the left the page with the line that fits, at the right its picture, on which the name is marked](../images/search-all.webp){ width="1080" height="680" loading=lazy }
/// caption
At the left the pages that were found, with the lines that fit. At the right the chosen one, with the words marked on it
///

Click on a page in the list, or go through them with ++arrow-down++ and ++arrow-up++, to see it at the right. **Open the
page** leads to it, with its whole text and all tools; so does a double click.

The column on the left narrows down what is searched, as [in the gallery](#show-only-some-of-the-pages). The buttons open
lists in which you can tick several. At first everything is searched, and they say **all**:

| In the column | What you can choose | An example |
| --- | --- | --- |
| **Volumes** | One or more of your volumes | You know that it is in one of the two court books |
| **Search in** | **Text**, **Table**, **Marginal note**, or another kind of region. The number says how many there are; a kind that you have none of is dimmed | You look for a sum, and it stands in a table |
| **Status** | **Unsure**: lines with words that the model was unsure of | You want to check how a name was read wherever it is in doubt |
| | **Corrected**: lines that you have changed | You look for something that you wrote yourself |
| | **Checked**: lines that you have corrected or marked as right | You want to quote only what somebody has looked at |
| **Tags** | **Person**, **Place**, **Date**, or a tag of your own: lines in which words are [tagged](tags.md) so | You look for *Berg* as a surname, not as a hill |
| **Years** | The years that the archive or library gives for a volume. It is there once your volumes are from different years. A volume without a year is left out when you choose some | You look for somebody who lived around 1720 |
| **Confidence per line** | How sure the model was of a line | You want only what is safely read, or only what is not |
| **Length per line** | How many characters a line has | You look for headings, which are short |

You need not type anything: with **Table** alone you get every page that has a table, and with **Person** every page on
which somebody is tagged, with the names marked. Several kinds of region, or several kinds of tag, widen the search; a kind
of region together with a tag narrows it.

The filters are always there beside the pages that were found. As soon as you have set one, **Show all** stands above them
and takes all of it back; the word that you search for stays.

- **The page that fits best comes first.** One that has all your words comes before one that has a single one, and a rare
  word counts for more than one that is on every page.
- **Old spellings and misread letters do not hide a page.** *Växjö* finds *Wexiö*, and *Pettersson* finds a line in which
  the model read *Pcttersson*. So words that only look alike are in the list too: *Johanna* also finds *Johansson*.
- **"similar word" beside a page** says that what you typed does not stand there, only something that looks like it. If you
  typed one word, those pages come last.
- **To have just one spelling**, put it in quotation marks: `"Johansson"`. The other
  [signs of the search on a page](look.md#search-the-text) work here as well.
- **Volumes are found by their names**, and stand above the pages.

### Search by meaning

You look for thefts, but the page says that somebody has *taken* some zinc and sold it. No word is the same, so a search
for the words does not find it. Beneath the search field, choose **Meaning** instead of **Words**: now pages about
the same thing are found, whatever words they use. If a search
for words finds nothing, it offers the same with a button.

![The search page with "Meaning" chosen instead of "Words", and "stöld av metall" (theft of metal) in the field. Two pages of a police report about stolen zinc are found, both marked "by meaning"; on the picture of the first, the passage is marked](../images/search-meaning.webp){ width="1080" height="680" loading=lazy }
/// caption
*Stöld av metall*, theft of metal, leads to a police report of 1874 about stolen zinc. Neither word stands on the page
///

1. **Choose Meaning.** The first time, a model is downloaded. On a computer with a graphics card of its own that is Saga, a Swedish
   model of 264 MB, and on others a smaller one of 135 MB, which finds somewhat less. Either runs on your computer, and your
   pages stay there.
2. **Let it go through your pages.** It has to do that once. Beneath it you see how many pages are ready, and soon
   about how long the rest will take: a few seconds for the examples, some minutes for thousands of pages, and longer on
   an old computer. You can search meanwhile. **Stop** ends it, and **Go on** takes it up again where it was.
3. **Ask in your own words**, for example *en sjuk man som ligger till sängs*, a sick man who lies in bed.

A page with **by meaning** beside its number is there for what it is about. The passage that fits is marked as a whole, and the
words that you typed need not be in it. Pages that do have your words are still found.

- **Look at what you get.** The model is often right, but not always: a page can be in the list that has little to do with
  your question. For a name or a place, **Words** is the better one.
- **Very short passages**, of fewer than four words, are only found by their words where Saga is used: they say too little to
  be about something.
- **What is ready stays ready**, also when you close ra-atr. New pages, and those that you correct, are gone through the
  next time that you search.
- **In quotation marks** only the words count, as always.

### Search the pictures of all volumes

You remember a map, and not which volume it is in. Choose **Pictures** beneath the search field: the pictures of all your volumes
stand side by side. Write what you look for, and those that fit it best come first. **Volumes** and **Kinds** in the column
narrow them down, and **Search with a picture** and **Similar** work as [in one volume](#find-a-picture-by-what-it-shows).
How large the pictures are is chosen at the right above them.

![The search page with "Pictures" chosen, and "a map" in the field. The two maps come first, and each picture has the name of its volume below it](../images/search-pictures.webp){ width="1080" height="394" loading=lazy }
/// caption
Asked for: a map, in all volumes
///

It is the same model, and it looks at each picture once: with many volumes the first search takes a while. Pictures have a choice
of their own, and do not stand among the pages that **Words** and **Meaning** find. The model puts pictures in an order, but
cannot tell whether even the first one fits.

On a page that you opened from here, **Back to results** stands at the top of the window. It leads back to the list as you
left it. If you began the search on a page, a button such as **Back to page 2** leads back to that page.

The search runs on your own computer, and nothing you type is sent
anywhere. Pages that have not been read cannot be found.

## From page to page

On an open page the other pages stand at the left. The arrows in the toolbar over the picture turn to the next page and to
the one before. To jump to another, click on the number between the arrows, or press ++p++, and type the one you want: `212`, or `7 right` for
the right half of an opening. An opening that is still one page is cut when you ask for one of its halves.

## Take a volume along

**Save the whole volume**, in the menu beside a volume's name, writes everything to one file that ends with `.ra-atr`: the
text, your corrections, the [other texts](compare.md#all-texts-of-a-page) of each page, how the scans are cut, and the
pictures that you opened. Pictures from Riksarkivet or another library are not in the file; they are fetched from there
again. Open it in
ra-atr on any computer, in a browser or in the desktop app, and go on where you were. Where the desktop app is installed,
a double click on the file is enough.

A notice says when the file is saved. In the desktop app it has a button, **Show in folder**, that opens the folder where the
file is.

![The menu beside the name of a volume: Rename, Add pages, Import transcriptions, Compare readings, List of tags in the volume, Export, Save the whole volume, Remove from this computer. Below them stands "Kept on this computer"](../images/volume-menu.webp){ width="377" height="524" loading=lazy }
/// caption
The menu beside the volume's name. At its foot it says where the volume is kept
///

If the volume is open there already, ra-atr says how much is read and corrected in each of the two, and asks before the
one in the file takes the other's place. They are not merged. If something in the file is damaged or missing, such as the
text of a page or its picture, it says so in the same question, while the good volume is still there.

The file is an ordinary ZIP archive. The pictures in it can be taken out without ra-atr. If another program is to go on
with the text, export it.

## See what is kept, and remove everything

Open the settings at the top right and choose **Kept on this computer**. Each of your volumes stands there with the room it
takes, and so does each model that has been downloaded, also in part. That helps when the disk is getting full: you see what
is worth removing. A single volume is removed in its own menu, and a model [where you choose it](models.md).

![The window "Kept on this computer": the volumes and the model for tags, each with the room it takes, and what they take in all. Below stand the buttons Done and Remove everything](../images/kept-here.webp){ width="552" height="504" loading=lazy }
/// caption
What ra-atr keeps, with the largest first
///

**Remove everything** is for a computer that is not yours, as in a reading room, or that you are giving away. All volumes go
with their pictures, texts and corrections, and so do the models, your settings, your keys and the log. The app asks first,
since nothing of it can be brought back: [save the volumes](#take-a-volume-along) or export the texts before that. If ra-atr is
open in other windows, they stop as well. Files that you have exported or saved stay where you put them.

When it says **Everything is removed**, close the window. If you open the app again, it begins as the first time.
