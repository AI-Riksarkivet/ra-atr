# Choose What Reads

Each model has learnt to read one kind of page, so take the one that fits yours. The button at the top right names the
model that reads and what it runs on, **WebGPU** (your graphics card), **Processor**, **Server** or **Anthropic**, and
opens the choice. While a page is being read, no other model can be chosen: wait until it is done, or press **Stop the reading**
there.

![The window "Read with". Under "Swedish handwriting and old print", "Typed pages and modern print" and "Medieval manuscripts" stand the models, each with the time for a page, the size of the download, its licence and a link](../images/read-with.webp){ width="712" height="832" loading=lazy }
/// caption
On a computer with a graphics card. Each model stands under the kind of pages that it reads
///

| Your pages | Model | What you get |
|---|---|---|
| Swedish handwriting and old print, 17th–19th century | [Swemotron-HTR](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr) (recommended) | The whole page in reading order: text, headings, tables |
| The same | [Swedish Lion 2024](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2), [Swedish Lion 2026](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char), [MiniCPM-OCR](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr) | The page line by line, with the exact place of each |
| Typed pages and modern print, in many languages | [Nemotron](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | The whole page in reading order: text, headings, tables, formulas |
| Medieval manuscripts in Latin, French, Spanish and German | [Tridis](https://huggingface.co/magistermilitum/tridis_v2_HTR_historical_manuscripts) | The page line by line, with abbreviations written out in full |

**Is it old print?** Look at the letters. In blackletter, or where a long ſ stands for an s, take Swemotron-HTR, and also for a
printed form that is filled in by hand. Nemotron takes the ſ for an f and writes *fom* for *som*. For typed lists and for print
as in a book of today, take Nemotron: Swemotron-HTR gets figures and years wrong there.

The links lead to the models' own pages, which say who made them and how well they read. In the window it is **About the
model**, and beneath it stands the model's licence. Swedish Lion 2026 asks for something in return: if you publish what you
made with it, name Riksarkivet and the model. **On a server** has the models that the server offers, also
[those of other makers](../getting-started/other-models.md). Some of them do not say where on the page their text stands.

The model that reads is marked **Selected**. **On this computer**, **On a server** and **With Claude** are tabs: you can look
at them all, and nothing changes until you select a model or connect a server there.

## The small models

The app has a few more models that help. There is nothing to choose, and the window lists them last.

| Model | What it does | When it is loaded |
|---|---|---|
| Find regions and lines | Finds where on the page the text stands, for the models that read line by line | Together with the first of those models |
| [Suggest tags](tags.md) | Finds names, places and dates in the text | When you press **Suggest tags** |
| [Suggest what pictures show](volumes.md#the-pictures-of-a-volume) | Tells seals, stamps, photographs, maps and drawings apart | When you press **Suggest kinds** among a volume's pictures |
| [Find similar pictures](volumes.md#find-the-ones-that-look-alike) | Finds pictures that are alike, or that [show what you write](volumes.md#find-a-picture-by-what-it-shows) | When you press **Similar** below a picture, or look for pictures in a volume or in all of them |
| [Search by meaning](volumes.md#search-by-meaning) | Finds pages that say it in other words | Once you choose **Meaning** beneath the search field |

Each is downloaded the first time, 95 to 316 MB, and starts from your computer after that. Until you use them, nothing of
them is downloaded. The search by meaning has a better model for
computers with a graphics card, and a smaller one for the others. Those for tags and meaning leave the memory a minute after their last work.

## What the window says of your computer

The window tells you first whether the browser can use a graphics card, and for each model how long a page takes on your
computer:

| It says | What to expect |
|---|---|
| **seconds** | The model runs on the graphics card. Chrome and Edge are the fastest |
| **2 min**, for example | It runs on the processor, or on graphics that are built into it. The time is that of an ordinary laptop. Once you have read a page, it is how long that took here |
| **Needs a graphics card** | It does not run here. Nemotron and MiniCPM-OCR need a card that the browser can use (WebGPU) |
| **The computer has little memory** | A model may not run here. While it reads, it takes 4 to 6 GB |

Without a graphics card take Swemotron-HTR too. Swedish Lion 2024 needs less time for a page, but makes more mistakes:
in [two letters](readings.md) it got 9.4 % of the characters wrong, and Swemotron-HTR 3.0 %.

If you have a card and the browser does not use it, see [On Your Graphics Card](../getting-started/webgpu.md). To let
another computer read, see [A Server That Reads](../getting-started/server.md).

## Read with Claude

Claude is a general model that Anthropic runs on its own computers. It needs neither a graphics card nor a server of
yours, but it costs money, and your pages leave the computer. We have not tried how well it reads old handwriting, so
begin with one page and [compare it](compare.md) with what Swemotron-HTR reads.

1. Get an API key in the [Claude Console](https://platform.claude.com/settings/keys). You need an account there with
   credit on it. A subscription to the Claude app is something else, and does not give you one.
2. Press the button at the top right and choose **With Claude**.
3. Paste the key and press **Read with Claude**.
4. Read a page as always.

![The window "Read with", with "With Claude" chosen. Three points say that the picture of each page goes to Anthropic, that it is kept there for 30 days, and that a page costs about 5 US cents. Below them the field for the API key and the button "Read with Claude"](../images/claude.webp){ width="712" height="798" loading=lazy }
/// caption
What leaves the computer and what a page costs is said before you give the key
///

- **What is sent:** the picture of each page that you have read, straight from your computer to Anthropic. The rest of the
  volume stays with you. Only read pages that you may send there.
- **What it costs:** about 5 US cents for a page, reckoned from Anthropic's prices and not measured. A page with much text
  costs more. After each page the window says what your pages have cost on this visit.
- **Your key** is kept until you close the window or press **Disconnect**. The next time ra-atr starts with the model that
  you had before, so no page goes to Anthropic unless you choose it again.
- **Words** and **Attention** cannot be chosen, because Claude does not say where a word stands. It does say where each
  region stands. Look at the boxes before you rely on them.

## What a model takes of your computer

A model is downloaded once, 1.4 to 2.6 GB. Use an ordinary window for that: a private one forgets the model when it is
closed, and Chrome's already after some ten minutes without use. When the app has moved to a new version of a model that
you have, **New version** stands in place of **Downloaded**. You are asked before that is downloaded, and it takes the
place of the one on your computer.

If the connection breaks, or you close the window in the middle of it, what has come stays, and the download goes on from
there: by itself when the connection is back, or when you press **Download** again. So a slow connection does not have to
hold all the way. If you do not want the rest, **Remove from this computer** takes away what has come.

A model that is started holds its 4 to 6 GB of memory, also while it does nothing. When nothing has been read for ten
minutes ra-atr lets it go, so that your other programs can use the memory. It starts again by itself when you read. To
have the memory back at once, press **Free the memory** in the choice. To keep the model started, switch **Free the memory
after reading** off there.
