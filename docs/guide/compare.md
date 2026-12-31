# Compare Two Texts of a Page

**Compare** (:lucide-columns-2:) stands above the text, beside the name of the model that read it. It shows two texts of a
page beside each other, and **Stop comparing** ends it. If the page has been read once, there is only one. Then you choose
**Read with another model** there:

![The dialog "Read this page with". "Swedish Lion 2024" is chosen in the list of models, and the button below says "Read with Swedish Lion 2024"](../images/compare-with.webp){ width="712" height="832" loading=lazy }
/// caption
The model that you choose reads the page at once, and stays chosen for the next pages
///

The text that was there is kept as a *version* of the page, and as soon as the model is done, the two stand beside each
other. **Read again** keeps the former text too: a notice says so, and **Compare** in it shows both. A text that you
[import](import.md), or that [a PDF held already](open.md#pdf-and-tiff), can be compared in the same way.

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

## What you have corrected, and other pairs

Three questions come up often. Each needs another pair of texts:

- **What have I changed?** Hold the text on the page against what the model had read. If the page has no other text,
  **Compare** shows this by itself. Otherwise open the list of texts above the page's text, and press **Compare** beside the
  first one. You can also choose the entry **As it was read** in the comparison.
- **Which of two models read this page better?** Choose one of them at the left and the other at the right.
- **What did the model get wrong?** Hold what it had read against an imported transcription.

The names above the two columns are lists as soon as there is something to choose from. The next page then shows the same
two, if it has them.

You can only correct the text that is on the page. If another one stands at the left, the arrow, the bin and **Use this
text** are gone, and nothing you press changes a text. A line that you had removed is not in **As it was read** either:
ra-atr no longer knows it.

If the window is narrow, the two texts stand one under the other. Pull the edge between the page and its text to give them
more room, or give them the whole screen.

## On the full screen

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

## All texts of a page

The button above the text names the model that has read it, and opens the list of the page's texts: which model read each
of them and when, how many lines it has, and how many of these you have corrected, checked or tagged. If you had given the model a
prompt of your own, that stands there too. You can compare each text with the one on the page, put it there, or remove
it. The last two entries add another text.

![The list says "Swedish Lion 2024, on the page", below it "Swemotron-HTR" with the buttons "Compare" and "Use" and a bin, and last "Read with another model" and "Import a transcription"](../images/compare-texts.webp){ width="456" height="252" loading=lazy }
/// caption
The letter has two texts. The first is the one on the page
///

The versions stay on your computer with the volume, and go along when you [save it as a file](volumes.md#take-a-volume-along). An
export has the text that is on the page. If a model gives the same text again, no version is added.
