# Read

Let the model read one page, a whole volume, or a part of a page.

## One page

**Read the page** (++ctrl+enter++) reads the page you see. The text appears while it is written. If Swemotron-HTR or
Nemotron runs on your graphics card, the page also lights up where the model is looking. **Stop** keeps what is written so
far. A page that had a text already gets that one back.

![A letter with a yellow light on some of its lines. Beside it stand the first lines of its text](../images/reading.webp){ width="1080" height="680" loading=lazy }
/// caption
Swemotron-HTR writes the text of a letter. The light lies on what it is reading
///

The arrow beside the button has **Read with another model** for this page. With a model of other makers on a server it
also has [**Read with another prompt**](../getting-started/other-models.md#change-the-prompt).

## A whole volume

In the gallery the button reads all pages. On an open page that is in the menu under the arrow.

You can go on working while a volume is read. A server reads up to four of its pages at the same time, this computer one
after another. The top of the window says how far it is, with a **Stop** of its own. A notice tells you when it is done, and
how many pages did not come out whole. If the model fails on the way, **Try again** goes on with all pages that were left.
A server that stops answering is [waited for](#when-a-server-does-not-answer).

![The gallery of a volume. Some of its pages show their regions and how sure the model was, others a small turning wheel](../images/reading-volume.webp){ width="1080" height="680" loading=lazy }
/// caption
A server reads a volume. The pages that are done show their regions, and a wheel turns at those it is reading
///

To get a file as soon as the volume is read, [read and save it in one step](export.md#read-and-save-in-one-step).

## Scans as they come

If a scanner puts its pictures into a folder, the desktop app can read each of them as it arrives. You need not open every
batch by hand.

1. Open the folder with **Choose a folder**. It may still be empty.
2. Press **New scans** above the pages.
3. Choose whether the text is also to lie beside each scan, in the same folder: as plain text, as PAGE XML or as ALTO XML.
4. Press **Start**.

![The gallery of a folder with three pages. Above it "1 new page" is on, and below that stands what is done with new scans, with a button to stop](../images/new-scans.webp){ width="1600" height="480" loading=lazy }

What is unread is read first. After that, every picture or PDF that is put into the folder, or into a folder in it, becomes a
page of the volume and is read. The button says how many have come.

- **It takes some seconds.** The app looks into the folder every five seconds, and takes a scan when it no longer grows.
- **Your files stay as they are.** The text of `page 7.jpg` is called `page 7.txt`, and that of all pages of
  `report.pdf` is `report.txt`; as XML each page has a file of its own. If there is such a file already, it is
  left alone, and you are told.
- **It ends when you close the app.** To go on another day, open the folder again and press **Start**. The texts that lie
  beside the scans open with them, and only what is new is read.
- **If the drive is away,** the button says so, and the app goes on trying.

A browser cannot look into a folder again, so the button is in the [desktop app](../getting-started/desktop.md) only.

## An empty page or form

Swemotron-HTR and Nemotron often write something for a page on which nothing is written: a few figures, or the same word
over and over. They hardly believe in it themselves. If at least half of a page's lines are such guesses, ra-atr leaves
those lines out and says how many there were. The printed headings of an empty form stay.

If there is writing on the page after all, draw a frame round it as below. In a frame nothing is left out.

## When the model leaves something out

Now and then Swemotron-HTR begins in the middle of a page, jumps over a paragraph, or leaves out a note in the margin or
one of two columns, and is as sure of the rest as ever. ra-atr sees it on the picture: there is writing with no text to it.
It then reads that by itself:

- **If a part of the page's height has no text**, the whole page is read once more at a smaller size, where the model mostly
  reads all of it. The new text is taken only if it has what the first one had, and more.
- **If text stands beside the part**, only that part is read, and its lines are put where they belong. What the page's text
  has already is left out.

**Beside the text it says** how many words came of it. It takes time on few pages: some in a hundred. **To turn it off**, open
the choice of model at the top and switch **Read a page again if a part was passed over** off.

It is done for whole pages that are read in the browser at full size, and not for those that a server reads. A short note of
a few words is not noticed, and not all others are either. If something is still missing, draw a frame round it as below.

## Notes in the margin

A model reads a page from top to bottom, and often writes the lines of a note in between those of the text beside it, so
that neither can be read. After Swemotron-HTR has read a page of running text, ra-atr looks at where the words stand and
takes such a note out: it becomes a region of its own, a **Marginal note**.

- **A heading or a name** in the margin comes before the paragraph that it stands beside.
- **Words that were added to the text** come after that paragraph.
- **No word is changed or lost.** Only the order is another.

It is not done on pages with many figures, such as accounts, where everything stands beside something. If a line was taken
for a note and is none, [join it with the text again](correct.md#two-regions-that-are-one).

## A part of a page

To read only a part, choose the region tool :lucide-square-dashed-mouse-pointer: above the picture, or press ++r++, and
draw a frame round it. The part is read as soon as you let go of the mouse.

![The upper half of a letter. The tool beside the hand is on, and a blue frame lies round the first three lines](../images/read-part.webp){ width="640" height="480" loading=lazy }
/// caption
With the region tool (**1**) a frame is drawn round the first three lines, and only they are read
///

Swemotron-HTR and Nemotron in this browser also look at a little of the page round the frame, since they have learnt from
whole pages. You get only what stands inside it: a line that the frame cuts through belongs to it when its middle does,
and of a long line you get the words in the frame.

On a page that has text already, what is read in the frame takes the place of the lines in it, and the other lines stay. A
server that reads whole pages may not say where each line stands: there the whole region that the frame lies in is
replaced, and ra-atr asks first.

## Write it yourself

You can also write the text without a model, for example when it is to be the right answer that models are measured
against. Choose the region tool, press **Write it yourself** at the top of the picture, and draw the frame. The first line
opens at once: type what it says, press ++shift+enter++ for the next line, and ++enter++ when you are done. No model is
downloaded or asked.

## Read again

**Read again** gives the page a new text, and keeps the one that was there, with your corrections, so that you can
[compare the two](compare.md) and go back. If you correct a page while it waits to be read again, it
stays as it is and says so, with a button that reads it anyway. Where you had only parts of a page read, it reads these
again, and **Read the whole page** reads everything.

## Long readings

After the first scans the top of the window also says how long the rest will take. It reckons from the scans that it has
read.

ra-atr keeps the computer awake while it works, as long as its window can be seen. The screen stays on and does not
lock. If it has to lock where you work, switch this off: press the button with the model's name.

Behind other windows ra-atr reads on, but the computer may then go to sleep as it usually does. To hear when it is done,
press the bell :lucide-bell: beside the model's name:

![The top right corner of the window: the model's name, "Reading 6 of 8, less than a minute left", and beside it a bell that is on](../images/bell.webp){ width="623" height="48" loading=lazy }
/// caption
The bell is on. It is there while several pages are read
///

The first time, the browser asks you whether ra-atr may show notifications. If you are in another window when the
reading ends, the computer shows one, and a press on it leads to the pages. You also hear of it when the reading has
waited for five minutes, such as for a server that does not answer. The bell stays on until you press it again.

On huggingface.co the browser lets the app neither keep the computer awake nor show notifications. Open the app in a
window of its own there: press the button with the model's name, and then the one below the switches.

Every page is kept as soon as it is read. If you close the window before all are done, ra-atr asks first, and the next
time **Read 312 pages** goes on with the rest. It also asks while it copies pictures that you have opened, or writes a file.

If the reading ends before it is done, because the window was closed or the computer stopped, ra-atr says so the next time
you open it: how many pages are still to be read, and in which volume. **Go on** reads those pages and no others, also where
you had selected only some. Close the notice if you do not want them read: it does not come back. A reading that you end
with **Stop** is not offered again.

### When a server does not answer

If the server stops answering, ra-atr waits and asks it again by itself: after five seconds, then less and less often, but
at least every five minutes. The pages keep their places, and the reading goes on without a press when the server is back.
So you can restart it, or leave a long reading alone overnight. It is the same when the download of a model breaks off.
If a server hangs without a word, ra-atr takes it for gone after a quarter of an hour.

A page that is being read again shows the text it had while it waits, and you can go on working with it. The text gives way
when the server is back and begins anew. If you have corrected, checked or tagged a line meanwhile, the page is not read
again: your text stays, and ra-atr says so.

![The gallery of a volume, of which some pages are read. A notice in the corner says "The server has not answered since", and has the buttons "Try now" and "Read with something else"](../images/away.webp){ width="1080" height="484" loading=lazy }
/// caption
The server was switched off in the middle of a volume. The pages with a blue dot wait for it
///

**Try now** asks at once. Meanwhile you can also connect another server under **Read with something else**, and it goes on
with the pages that are left. If the notice is in your way, close it. The button with the model's name still says what
ra-atr waits for, and a press on it shows the rest.

The pages of a volume from Riksarkivet wait in the same way while the archive sends no pictures. Your own files are read
meanwhile. If the archive has trouble with a single picture, that page is marked **Failed**, and the reading goes on.
