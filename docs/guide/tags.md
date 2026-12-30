# Tag People, Places and Dates

The search finds a name that you know. With tags you find everybody who is named in a volume, also those you did not know
of, and you get an index with the page of each. You tag the words yourself, or have a model suggest what to tag. It tags
nothing on its own.

## Tag a word

1. Press **Tags** (:lucide-tag:) above the text.
2. Choose a word: press on it in the text, or on the page. For a name of several words, draw over them in the text with
   the mouse, or choose the first and press ++shift+arrow-right++ for each word more. The words are lit in the text, and
   a single word on the page as well, wherever you pressed it.
3. Press **Tag as** above the text, and choose **Person**, **Place** or **Date** in the list.

![Tags is open above the text of a police report. Names such as "Tobias Johansson" are blue and dates brown, and the name that is chosen is lit in its line](../images/tags.webp){ width="1080" height="680" loading=lazy }
/// caption
A police report from 1874. The dealers, the constable and the suspect are tagged as persons
///

The words get the colour of their tag. When the pointer rests on them, they say which one it is. To take a tag away,
choose the word, and press the same kind in the list again. ++ctrl+z++ takes back the last thing you did.

It is quicker with the keyboard: ++shift+n++ opens the tags, the arrow keys go from line to line and from word to word,
and ++1++, ++2++ and ++3++ tag the chosen word as a person, a place or a date.

A name that begins on one line and ends on the next gets a tag on each of them, and the list has it as two names.

## Have tags suggested

A small model can look for the names, so that you only have to say yes or no.

1. Press **Tags** (:lucide-tag:). **Look for** opens a list: tick what you want to find. People, places and dates are
   ticked from the start, and you can add trades and titles, organisations, money, and a [tag of your
   own](#a-kind-of-your-own).
2. Press **Suggest tags** (:lucide-text-search:). The first time, the model is downloaded: 126 MB. It runs on your
   computer, also without a graphics card, and your text stays there.
3. What it finds gets a dashed line under it, in the colour of its kind. Press **Go through them**.
4. The first suggestion is chosen, in the text and on the page. Press **Yes, person** (or place, or date) if it is
   right, and **No tag** if it is not a name. If it is something else, choose the right kind under **Tag as**. The next
   suggestion comes by itself.

![Suggestions on a police report: dashed lines under the names in the text, and above it the buttons "Yes, person", "No tag" and "Accept all"](../images/tags-suggested.webp){ width="1080" height="680" loading=lazy }
/// caption
The first name has got its tag, and the next suggestion is chosen
///

Above the text you see how many suggestions are left. With the keyboard, ++1++, ++2++ and ++3++ say what it is, and ++0++
that it is nothing. **Accept all** takes everything that is left as it is suggested, and ++ctrl+z++ takes that back in one
step.

You can stop in the middle. Suggestions that you have not answered wait beside the tags, also when you close ra-atr and
come back another day. One goes away by itself if its line is changed or read again.

A suggestion is not a tag. It stands in no file that you export, and not in a [saved volume](volumes.md#take-a-volume-along)
either, until you have said yes. It is kept only in the browser or desktop app that found it.

The model has learned from Swedish texts, most of them old. It was tested on 170 texts that it had not seen. Of the
names that experts had marked there, it found 96 in 100 persons, 88 places and 83 dates. Of its own suggestions, 96 in
100 persons, 88 places and 90 dates were such a name. Where a name begins and ends it says differently more often: it
takes *Constable Larsson* with the title, as the experts did. It has also learned from handwritten records of Swedish
and Finnish archives, so it knows names in old spelling and among long titles. It makes more mistakes in other
languages, and where the text is read wrongly. Trades and organisations are harder for it than people, places and
dates.

## Have a whole volume tagged

You do not have to open the pages one by one. The model can go through all that have been read, while you do something else.

1. Open the volume, and press **Tags** (:lucide-tag:) above its pages. **Look for** has the same list as on a page.
2. Press **Suggest tags on 40 pages**; the button says how many there are. For some pages only, select them first: then it
   says how many you have selected.
3. You see which page it is at, and about how long is left. **Stop** ends it. What was found by then stays, and next
   time it goes on with the pages that are left.
4. Under each page you see how many names were found on it, by colour. A dashed square means that they are only
   suggested. Point at one to see the names.
5. Press **Go through them** to say yes or no to each. When a page is done, **Go on to page …** opens the next one that
   has suggestions.

![The pages of a volume, and above them the row Tags: the list "Look for", how many suggestions there are on how many pages, and the buttons "Go through them" and "Accept all". Under each page stand dashed squares in the colours of person, place and date, with how many were found](../images/tags-volume.webp){ width="1080" height="680" loading=lazy }
/// caption
The examples have been looked through. Nothing is tagged yet
///

**Accept all** tags everything on these pages as it is suggested. That is quick, and gives you a list of the names in the
volume at once, but the model's mistakes come along. In the test above, 4 in 100 suggested persons were wrong, 12 places and
10 dates. **Undo** above the pages takes all of it back in one step.

In a trial without a graphics card, the eight pages of the examples took ten seconds. When you come back to the volume, the
suggestions that you have not answered are still there, and the pages that were looked through are not looked through again.

## A kind of your own

You can make a kind yourself, such as *ship*. There are two ways:

- **To have it looked for**, open **Look for** and write its name at the bottom, under **Your own tag**. It is ticked at
  once, and **Suggest tags** looks for it by its name alone. The model has not learned such a kind, so expect more
  mistakes.
- **To tag words with it yourself**, choose a word on a page, open **Tag as**, and write its name at the bottom.

Either way it gets a colour and a number like the others, and it is there in all your volumes, in this browser. The
cross beside it in **Look for** takes it out of the list. Words that are tagged with it stay so.

## See everybody in the volume

**List of tags** has every name once, in alphabetical order, with the pages that it stands on. Open it above the pages of
a volume, beside the tags, or on a page from the menu beside the volume's name. Press on a page to go to the word there.

![The list of tags in the volume: persons, places and dates by their names, each with links to its pages](../images/tags-list.webp){ width="712" height="494" loading=lazy }

Names count as the same if they are spelled alike. *Johansson* and *Tobias Johansson* are two entries, though they may
be one man. **Save as CSV** writes the list to a file for a spreadsheet, with a row for each place.

## What happens to your tags

- If you correct a line, split it or join it, its tags stay with their words.
- If you have a page read again, the new text has no tags. The old text is kept with them, among the
  [other texts of the page](compare.md#all-texts-of-a-page).
- They are saved with the volume, and stand in the files that you export as TEI, PAGE XML, Excel, CSV and JSON.
  [Export](export.md#tags) says how.
