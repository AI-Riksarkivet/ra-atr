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
menu. If you have the text already, paste it: each line of it becomes a line of its own. For the rows of a table there are
[tools of their own](tables.md#put-rows-and-columns-in-order).

## Go to the lines that the model was unsure of

++k++ goes from one unsure line to the next, and marks the one that you leave as right. The check mark beside a line does
the same for that line alone.

**Filter**, beside the search above the text, narrows the text down to unsure lines, corrected ones, or kinds of region.
It can also go by the confidence and the length of each line.

![The filter is set to unsure lines. Eight of 17 are left, and their doubtful words are marked on the page](../images/filter.webp){ width="1080" height="680" loading=lazy }
/// caption
Only the lines with words that the model was unsure of. Those words are marked on the page as well
///

When the rest of the page is right as well, choose **Mark the page as checked** below the text, or press ++shift+k++. The
page then has a green check mark beside its number, and the gallery says **Checked** there.

## What the percentages say

The words that the model was unsure of are underlined, and a dot marks the lines with such words. The percentages on the
right say how sure it was, its **confidence**: each line has the average of its words, and the region's row above them
that of the whole region, without the lines that you have corrected or checked. Once you have seen to all of them, it
says **checked** there.

The confidence is the model's own opinion. It does not say how much is right, and a sure word can be wrong. Some servers do
not send it, and then it is not known.

## Regions that are not right

Click on a region's name in the picture, and it gets a frame. Pull an edge or a corner to resize it. The small bar at the
frame moves it, reads it again in its new place, or removes it. With the keyboard, choose **Move or resize** in the
region's menu in the text.

![A small region in the margin of a page has a blue frame with eight grips, and a bar with three buttons](../images/region.webp){ width="1080" height="680" loading=lazy }
/// caption
The note in the margin is a region of its own. Its frame is open to be changed
///

++delete++ removes what is chosen: a region, a line, or what stands in a cell. Undo brings it back.

A line that a line model has found has a frame of its own, and can be changed in the same way.
