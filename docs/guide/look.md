# See and Search

See where on the page a word of the text stands, and find words.

## Point at it

Point at a line, a word or a cell of a table in the text, and it is shown in the picture. Point in the picture, and it is
shown in the text.

The wheel zooms at the pointer, dragging moves the page, and two fingers on a trackpad do both. Below the picture **Fit**
shows the whole page again, and **1:1** the picture in its own size. The four arrows (:lucide-expand:) beside them, or
++f++, give ra-atr the whole screen.

## Look closer

**Magnifier** above the picture, or ++z++, lays a magnifying glass under the pointer. It shows the scan's own detail while
the rest of the page stays as it is, which helps with one hard word. Press again and it is gone. Hold ++z++ down for a quick
look: the glass is there for as long as you hold the key. Over an [enlarged table](tables.md) use the button, for there the
letters you type go into the cells.

When you have zoomed in, the small picture of the page at the left shows **which part you see**: a blue frame, with the rest
darkened. Drag the frame, or press somewhere else on the small picture, and the page moves there. A volume with a single
page has no small pictures, and so no such frame.

![A letter that is zoomed in, with the magnifying glass over a word, and at the left a blue frame on the small picture of the page](../images/look-closer.webp){ width="1080" height="680" loading=lazy }
/// caption
The glass over a word, and at the left the part of the page that is in view
///

## What is drawn on the page

**Layers** above the picture lists what can be drawn on the page. Each layer has a switch, and several can be on at the
same time:

| Layer | Key | What you see |
|---|---|---|
| **Regions** | ++b++ | The parts of the page |
| **Lines** | ++l++ | Every line, where the model gives them |
| **Words** | ++w++ | A box round every word |
| **Attention** | ++a++ | Where the model looked while it read |

++m++ hides them all, and brings them back.

<div class="grid" markdown>

![The corner of a letter, with one green frame round all of its text](../images/marks-regions.webp){ width="340" height="250" loading=lazy }
/// caption
**Regions**
///

![The same corner, with a green outline round every line](../images/marks-lines.webp){ width="340" height="250" loading=lazy }
/// caption
**Lines**, read by Swedish Lion 2024
///

![The same corner, with a violet box round every word](../images/marks-words.webp){ width="340" height="250" loading=lazy }
/// caption
**Words**
///

![The same corner, with a soft yellow light on the writing](../images/marks-attention.webp){ width="340" height="250" loading=lazy }
/// caption
**Attention**
///

</div>

The coloured square of a layer opens a row of colours to choose from. The sliders beside it make its outlines and its fill
stronger or weaker. ra-atr remembers what you choose, and **Reset** brings back the look that it came with.

**Found** is what a search has found. It has no switch, for it is drawn while you search. Its colour is the same on the page,
in the text, in the lists and where you replace a word. On the search page you can change it beside **Replace** too.

If a page has several kinds of region, such as text, headings and tables, the menu lists them too. There you can hide a
kind, or give it a colour of its own.

![The menu "Layers" over a letter. It has a row each for regions, words and attention, with a switch, a coloured square and sliders for outline and fill](../images/layers.webp){ width="1080" height="680" loading=lazy }
/// caption
Three layers at once: a green frame round the text, violet boxes round its words, and a yellow light where the model looked
///

## A picture that is hard to see

**Picture**, beside **Layers**, makes a pale or dark page easier to see. Pull **Brightness** and **Contrast**, or take the
**Colour** out. This changes only what you see: the model reads the picture as it is.

![The menu "Picture" over a page. Above are three sliders, below "Cut at the gutter", "Crop" and "Turn", each with a sentence that says what it does](../images/picture.webp){ width="1080" height="680" loading=lazy }
/// caption
The lower half of the menu is for [cutting, cropping and turning a scan](open.md#openings-covers-empty-pages-and-pages-on-their-side)
///

## Search the text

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
