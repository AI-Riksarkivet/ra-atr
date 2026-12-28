# See and Search

See where on the page a word of the text stands, and find words.

## Point at it

Point at a line, a word or a cell of a table in the text, and it is shown in the picture. Point in the picture, and it is
shown in the text.

The wheel zooms at the pointer, dragging moves the page, and two fingers on a trackpad do both. **1:1** shows the picture in
its own size, and the button beside it the whole page.

## What is drawn on the page

The buttons above the picture choose what is drawn all the time:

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
