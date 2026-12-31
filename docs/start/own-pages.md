# Read Your Own Pages

You have seen [how a page is checked](first-page.md). Now one of your own, from the photograph to the finished text.

## 1. Get a good picture

A scan is best, and a photograph from a phone will do. What counts is that it is **sharp**, and that the page **fills the
picture**. We had the same letter read from four pictures:

| One line of it | The picture is | Wrong characters in 100 |
|---|---|---|
| ![A line of clear handwriting](../images/quality-sharp.webp){ width="300" height="61" loading=lazy } | Sharp | 2 |
| ![The same line on darker paper](../images/quality-shadow.webp){ width="300" height="61" loading=lazy } | In shadow | 2 |
| ![The same line with soft edges](../images/quality-blurred.webp){ width="300" height="61" loading=lazy } | Blurred | 12 |
| ![The same line, coarse](../images/quality-small.webp){ width="300" height="61" loading=lazy } | Too small, 378 pixels wide | 13 |

- **Take the page from straight above.** An open book may be in one picture: ra-atr cuts it into its two pages.
- **Any of the usual kinds will do:** JPEG, PNG, WebP, TIFF or PDF.

Your file is never changed. ra-atr works with a copy.

## 2. Open it

![The start page: a field to drop pictures on. The number 1 stands at its button "Choose files", 2 at "From an archive or library"](../images/own-open.webp){ width="760" height="420" loading=lazy }

1. Drag the picture onto the field, or press **Choose files**. Several pictures or a whole folder work as well.
2. If the page is at Riksarkivet and has been scanned, press **From an archive or library** and type its reference
   code or image ID. Volumes of many other libraries open there as well
   ([how](../guide/open.md#a-volume-from-another-library)).

## 3. Choose the model

There are several, and each has learnt to read one kind of page.

``` mermaid
flowchart LR
  q{What are<br>your pages?} -->|Swedish handwriting<br>or old print| s[<b>Swemotron‑HTR</b><br>is chosen already]
  q -->|Typed, or print as<br>in a book of today| n[Choose <b>Nemotron</b>]
  q -->|Medieval manuscripts| t[Choose <b>Tridis</b>]
```

![A letter beside the words "The page is not read". The number 1 stands at "Change", 2 at the button "Download the model (1.4 GB) and read"](../images/own-read.webp){ width="1080" height="560" loading=lazy }

1. **Change** shows all models, what each is for, and how long a page takes with it on your computer.
2. Press this when the right one is chosen.

If your browser has no graphics card to work with, ra-atr says so first, and how long a page will take. **Continue anyway**
goes on.

## 4. Wait for the model, once

![A bar that is filled to a sixth. Above it stands "Downloading the model", and "245 MB of 1.4 GB"](../images/own-read-wait.webp){ width="496" height="142" loading=lazy }

The first time, the model is downloaded. How long that takes depends on your connection:

| Your connection | 1.4 GB takes about |
|---|---|
| 100 Mbit/s | 2 minutes |
| 20 Mbit/s | 10 minutes |

It is kept on your computer. The next time it only has to start.

## 5. Watch it read

The text appears line by line. How long a page takes depends on your computer:

| Your computer | A page of handwriting |
|---|---|
| With a strong graphics card | 3 seconds |
| A laptop with small graphics | 1 to 2 minutes |
| No graphics card that the browser can use | 2 minutes or more |

You can use your computer for other things meanwhile. If it takes too long, see
[My computer is old](questions.md#my-computer-is-old-can-i-use-it).

## 6. Check the text

Do as you did with the letter: ++k++ leads you from one unsure line to the next, and a double click corrects a word.
[Check and Correct](../guide/correct.md) has the rest, such as tables.

## A whole folder at once

If you have opened several pages, you see them side by side. The button **Read all pages** (1) says how many there are, and
reads one after the other.

![Four pages side by side, and the number 1 at the button "Read all 6 pages"](../images/own-volume.webp){ width="760" height="440" loading=lazy }

You need not sit and wait. Open a page that is done and check it while the others are read. When it has no unsure line left,
++k++ takes you to the next page that has one. If you close the window, the pages that are done are kept. The next time the
button offers to read those that are left.

## Keep your work safe

Your pages and their text are kept in this browser on this computer, and nowhere else. No copy lies on a server.

- **Export** the text when you are done, as you did with the letter.
- **Save the volume** if you want to go on with it later, or on another computer. Click on the volume's name at the top,
  and choose **Save the whole volume**. The file holds the pictures, the text and your corrections. To go on, open it in
  ra-atr like a picture.

Do both before you clear your browser's data: that removes your volumes too. On a computer that is not yours, you can
[remove everything](../guide/volumes.md#see-what-is-kept-and-remove-everything) when you are done.

[What can go wrong, and what helps](../guide/trouble.md){ .md-button }
[Questions](questions.md){ .md-button }
