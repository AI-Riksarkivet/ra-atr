# What ra-atr Does

ra-atr reads old documents for you. You give it a picture of a page, handwritten or printed, and it writes down what
stands there. You check the text beside the picture, and take it along as a Word file, a PDF that can be searched, or a
table for Excel.

[Your first page :lucide-arrow-right:](first-page.md){ .md-button .md-button--primary }
[Open ra-atr](https://riksarkivet-ra-atr.static.hf.space/){ .md-button }

## Four steps

<div class="grid" markdown>

![A field that says "Drop pictures, a PDF or a folder here", with buttons to choose them](../images/steps-open.webp){ width="460" height="288" loading=lazy }
/// caption
**1. Open** pictures, a PDF or a whole folder
///

![A letter with a yellow light on some of its lines, and beside it the text that is being written](../images/reading-step.webp){ width="460" height="288" loading=lazy }
/// caption
**2. Read.** The text is written while you watch
///

![A strip of handwriting, and below it the same line as text, open for correction](../images/steps-check.webp){ width="460" height="288" loading=lazy }
/// caption
**3. Check** it against the page, and correct it
///

![A list of formats with Word on top, and beside it the page as it will be in the file](../images/steps-save.webp){ width="460" height="288" loading=lazy }
/// caption
**4. Save** it, in one of thirteen formats
///

</div>

## What you need

- **A computer with Chrome or Edge.** Nothing is installed, you need no account, and it costs nothing.
- **For your own pages, a download of 1.4 GB.** That is the *model*, the part that has learnt to read. It is fetched once
  and then kept on your computer.
- **Some time, or a graphics card.** With a good graphics card a page takes seconds, on an ordinary laptop about two
  minutes.

To try it out you need neither of the last two: ra-atr comes with [pages that are read already](examples.md).

## Where your pages go

Nowhere. ra-atr runs in your browser, and so does the model.

``` mermaid
flowchart LR
  hub[(The internet)] -->|the model,<br>once| model
  subgraph computer [Your computer]
    page[Your page] --> model[The model<br>reads it] --> text[Its text] --> you([You check it])
  end
```

This changes only if you connect [a server that reads](../getting-started/server.md) yourself. Then the pages go to that
server.

## What it reads

| Your pages | How well it goes |
|---|---|
| Swedish handwriting from the 17th to the 19th century | This is what it was made for. On 174 test pages about 5 characters in 100 were wrong |
| Typed pages and modern print, in many languages | Very well: on two printed test pages in English 1 word in 100 was wrong. It needs a graphics card |
| Medieval manuscripts in Latin, French, Spanish and German | There is a model for them. We have not measured it |
| Handwriting in other languages | Worse. [One of the examples](examples.md#6-letter-in-danish) is in Danish, and you can see what comes of it |

It writes down what stands on the page, letter by letter and with the old spelling. It does not translate, and does not
explain the text.
