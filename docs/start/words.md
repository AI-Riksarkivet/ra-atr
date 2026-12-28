# Words Explained

The words that you meet in ra-atr and in this guide. Six of them are things that you can point at:

![A page of a police report with numbers from 1 to 6: at the volume's name, at an opening in the strip of pages, at a note in the margin that has a frame, at a line of the text, at an underlined word in it, and at a percentage](../images/words.webp){ width="1080" height="680" }
/// caption
**1** the volume, **2** an opening, **3** a region, here a note in the margin, **4** a line, **5** a word that the model was
unsure of, **6** the confidence
///

## Pages and text

Volume (1)

:   Pages that belong together: a folder of pictures, a PDF, or a volume from the archive.

Opening (2)

:   Two pages in one picture, as an open book has. ra-atr cuts it into its two pages.

Region (3)

:   A part of a page that belongs together, such as a paragraph, a heading, a table or a note in the margin.

Line (4)

:   One line of writing. You correct the text line by line.

Transcription

:   The text of a page, typed out.

## Reading

Model

:   The part that reads. It is a large file that has been trained on many pages together with their text. Which model you
    need depends on [what your pages are](../guide/models.md).

HTR

:   Handwritten text recognition: a computer reads handwriting.

OCR

:   Optical character recognition: the same for print.

Confidence (6)

:   How sure the model was of a word or a line, in percent. It is the model's own opinion. A word below 70 % is underlined
    (5).

Attention

:   Where the model looked on the page while it wrote a word. ra-atr shows it as a light on the picture.

Prompt

:   The instruction that a model gets together with the page. The models in ra-atr have theirs built in. You can
    [write one yourself](../getting-started/other-models.md#change-the-prompt) for some models on a server.

## Your computer

Browser

:   The program that shows web pages, such as Chrome, Edge, Firefox or Safari. ra-atr runs in it.

Graphics card

:   The part of a computer that draws the screen. It is also very good at the kind of arithmetic that models need: with a
    strong one a page takes seconds.

WebGPU

:   What lets a page in the browser use the graphics card. [On Your Graphics Card](../getting-started/webgpu.md) tells which
    browsers have it.

Processor

:   The part that does all other work in a computer. It can run the models too, but takes minutes for a page.

Memory

:   Where a computer keeps what it is working on. A model needs about 5 GB of it while it reads.

Server

:   Another computer that does the reading for you. You only need one if yours is too slow, or if many people are to share
    a fast one.

## How good a text is

Ground truth

:   A text of the page that is known to be right, because somebody who can read the hand has checked it. Only against such
    a text can one say how much of a reading is wrong.

CER

:   Character error rate: how many characters in 100 are wrong. 5 % is about one or two in a line.

WER

:   Word error rate: how many words in 100 are wrong. It is nearly always higher than the CER, as one wrong letter makes a
    whole word wrong.

Version

:   Another text of the same page: read by another model, read again, or typed by somebody.
    [Comparing](../guide/compare.md) shows where two of them differ.

## Files

`.ra-atr`

:   A whole volume in one file: pictures, text and corrections. ra-atr opens it on any computer.

CSV

:   A table as plain text, which Excel and every other spreadsheet can open.

PAGE XML, ALTO

:   Two formats for the text of scanned pages together with its place on them. Archives and libraries use them, and
    programs such as Transkribus read them.

hOCR

:   Does the same as a web page.

TEI

:   A format in which scholars publish texts.
