# Check and Correct

Find what the model got wrong, and put it right beside the picture. [Your First Page](../start/first-page.md) shows it on
an example.

## Correct a line

Double-click a line, or choose it and press ++e++. What is written on the page stands right above the field, with the word
that you are at lit in it. Double-click a word, and it is selected: type the right one. ++enter++ saves, ++tab++ saves and
takes the next line, ++esc++ leaves it as it was.

![Line 20 is open for correction. Above its field stands a strip of the page with the same line, and the word "zing" is marked in both](../images/correct.webp){ width="1080" height="680" loading=lazy }
/// caption
*zing* was double-clicked. It is selected in the field, and marked in the strip above it and on the page
///

### See what else a word may be

Where Swemotron-HTR was unsure of a word, it often had another one in mind. Double-click the word, and they stand below the
field under **Unsure word, choose**: first the word as it was read, then the others, the likeliest first. Press one to
take it, or go through them with ++alt+arrow-down++. In the letter, *Mommouth* may be *Monmouth*, and that is what the
page says. If you have opened the line at another word, **Go to the unsure word** stands there instead.

![The first line of the letter is open for correction. Below its field stands "Unsure word, choose", with "Mommouth" and "Monmouth" to choose from](../images/other-words.webp){ width="1080" height="680" loading=lazy }

The others are only what the model thought of, so look at the handwriting before you take one. It says them of the pages
that it reads on your own graphics card, not on a server or without a card.

## A line that is missing, or two in one

Now and then a model leaves a line out, runs two lines together, or breaks one in two. You put that right as in any other
text. Open a line for correction, then:

- **To write a line that is missing**, open the line above it, go to its end and press ++shift+enter++. Write it in the
  new field.
- **To split a line that holds two**, put the cursor where the second one begins, and press ++shift+enter++.
- **To join two halves of a line**, open the second one, go to its beginning, and press ++backspace++.

The buttons **New line** (:lucide-corner-down-left:) and **Join with above** (:lucide-corner-left-up:) below the field do
the same. Undo takes each step back.

![Line 4 of a letter is being written: "jag får åter". Above its field stands the piece of the page between lines 3 and 5, and on the page a blue frame marks the same place](../images/missing-line.webp){ width="1080" height="680" loading=lazy }
/// caption
For this picture, line 4 was taken out of the letter's text. It is being written again: the strip above the field shows
what stands on the page between lines 3 and 5
///

Once you have saved a new line, ra-atr looks for its words on the page, so that they light up there like all the others.
It may miss some that are squeezed in between two lines.

If the line is missing at the end of a region, or the region has no text at all, choose **Write a line** in the region's
menu (:lucide-ellipsis-vertical:). If you have the text already, paste it: each line of it becomes a line of its own. For
the rows of a table there are [tools of their own](tables.md#put-rows-and-columns-in-order).

## Go to the lines that the model was unsure of

++k++ goes from one unsure line to the next, and marks the one that you leave as right. The check mark beside a line does
the same for that line alone.

When a page has no unsure line left, ra-atr says so and names the next page that has one. Press ++k++ again to go there. So
one key leads you through a whole volume, and you skip the pages where the model was sure of every word.

![The letter is corrected. A notice in the corner says that no unsure line is left on this page, and that 4 lines are unsure on page 2. It has the button "Mark the page as checked"](../images/next-page.webp){ width="1080" height="680" loading=lazy }

**Filter**, beside the search above the text, narrows the text down to unsure lines, corrected ones, or kinds of region:
open **Status** or **Regions** and tick them. It can also go by the confidence and the length of each line. It stays on
when you turn the page, and ++k++ then goes only to lines that it shows.

![The filter is set to unsure lines. Five of 17 are left, and their doubtful words are marked on the page](../images/filter.webp){ width="1080" height="680" loading=lazy }
/// caption
Only the lines with words that the model was unsure of. Those words are marked on the page as well
///

Press **Confidence** above the lines, and each region has the lines that the model was least sure of first. Press it again
for the surest first, and **Line** for reading order. The regions stay where they are, and so do the rows of a table. A line
that you correct keeps its place too, so you can go on with the one below it.

![A police report with three regions. In each, the least sure lines come first, with the confidence beside them](../images/sort-lines.webp){ width="1080" height="680" loading=lazy }
/// caption
Each page opens in reading order. Sorting changes only this list: the text itself, and what you export, stay as they are
///

When the rest of the page is right as well, choose **Mark the page as checked** below the text, or press ++shift+k++. The
page then has a green check mark beside its number, and the gallery says **Checked** there.

## The same mistake on many pages

If the model has misread a name again and again, you can correct it everywhere at once. Press **Search in
all volumes** at the top, type the name, and press **Replace**. You see every place before it is changed: [Replace a word in the whole
volume](volumes.md#replace-a-word-in-the-whole-volume).

## What the percentages say

The words that the model was unsure of are underlined, and a dot marks the lines with such words. The percentages on the
right say how sure it was, its **confidence**: each line has the average of its words, and the region's row above them
that of the whole region, without the lines that you have corrected or checked. Once you have seen to all of them, it
says **checked** there.

The confidence is the model's own opinion. It does not say how much is right, and a sure word can be wrong. Some servers do
not send it, and then it is not known.

## Regions that are not right

Click on a region's name in the picture, and it gets a frame. Pull an edge or a corner to resize it. With the small bar at
the frame you move it, say what it is, read it again in its new place, or remove it. With the keyboard, choose **Move or
resize** in the region's menu in the text.

![A small region in the margin of a page has a blue frame with eight grips. Above it a small bar with its name and four buttons](../images/region.webp){ width="1080" height="680" loading=lazy }
/// caption
The note in the margin is a region of its own. Its frame is open to be changed
///

++delete++ removes what is chosen: a region, a line, or what stands in a cell. Undo brings it back.

A line that a line model has found has a frame of its own, and can be changed in the same way.

## What a region is, and what is read first

A model says of each region what it is, such as a heading, a text or a table, and it numbers them in the order in which
they are read. Now and then it is wrong about the one or the other. You put both right in the region's menu
(:lucide-ellipsis-vertical:) in the text.

**Kind of region** says what it is. The files that you export follow: in Word, a heading becomes a heading, a caption
stands in italics, and a note in the margin in smaller letters.

**What a picture shows** is a kind too: **Photograph**, **Drawing or print**, **Map**, **Seal** or **Stamp**. The models often
say no more than **Picture**. Once you have said which pages have a seal, the gallery's filter finds them for you among
hundreds of others. Choose **Picture** if none of them fits.

**A note in the margin** is often called plain text by the model. When a page is read, ra-atr therefore looks at where each
region stands. A small one with words in it, at the side of a broad text, becomes a **Marginal note**. ra-atr leaves it as
it is when it is not sure: a number, an abbreviation, or a note beside a table or on a page with two columns. If it was
wrong, give the region another kind in the same way: what you have chosen stays. Pages that were read before ra-atr could do
this, such as the example pages, keep the kinds that they have until you read them again.

![A page of a police report with a note in its margin. The menu of that region is open, and beside "Kind of region" a list with twenty-one kinds. "Text" is chosen, and the pointer is on "Marginal note"](../images/kind.webp){ width="1080" height="760" loading=lazy }
/// caption
This page was read before ra-atr looked for notes in the margin, and the note is called plain text. **Marginal note** says
what it is
///

**Earlier in the text** and **Later in the text** move the region by one place. The numbers on the page show the order.
The text is shown, copied and exported in that order.

![A printed page. The table in its middle has number 4, and the paragraph below it number 3. The table's menu is open, and the pointer is on "Earlier in the text"](../images/order.webp){ width="1080" height="680" loading=lazy }
/// caption
The model wrote the table (4) after the paragraph that stands below it (3). One press on **Earlier in the text** puts it
where it belongs
///

The keys do it too: ++alt+arrow-up++ and ++alt+arrow-down++ move the chosen region. If you have chosen a line, they move
that line within its region.

If many regions are in the wrong order, as when the columns of a newspaper were mixed up, choose **Put the regions in
order** in the menu of any region. Then press the regions on the page, one after the other, as they are to be read. The
first that you press becomes number 1, the next number 2, and so on.

![The same page. The tool bar above it says "Press them in reading order", 2 of 4, with the buttons "Sort by place", "Cancel" and "Done". Two regions are numbered 1 and 2 on a blue ground](../images/order-all.webp){ width="1080" height="680" loading=lazy }
/// caption
Two regions have been pressed. Those that you have not pressed yet keep their order after them
///

- Pressed one too early? Press it again, and it is out of the order.
- **Sort by place** does it for you: column by column, each from its top. Press regions afterwards to correct that.
- **Done** or ++escape++ keeps the new order, and **Cancel** goes back to the one that was. ++ctrl+z++ takes all of it back
  in one step.

If you read a region again, it keeps the kind that you have given it, unless the model finds a table there, or several
regions.

### Two regions that are one

A model may break a paragraph in two, or ra-atr may take a line for a note in the margin that is none. Choose **Join with
the region before** in the menu of the second one: its lines come after those of the first, and the frame goes round both.
Undo makes them two again. A table stays by itself.
