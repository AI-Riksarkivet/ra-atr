# Choose What Reads

Each model has learnt to read one kind of page, so take the one that fits yours. The button at the top right names the
model that reads and what it runs on, **WebGPU** (your graphics card), **Processor** or **Server**, and opens the
choice. While a page is being read, no other model can be chosen: wait until it is done, or press **Stop the reading**
there.

![The window "Read with". Under "Swedish handwriting", "Printed and typed pages" and "Medieval manuscripts" stand the models, each with the time for a page, the size of the download, and a link](../images/read-with.webp){ width="712" height="832" loading=lazy }
/// caption
On a computer with a graphics card. Each model stands under the kind of pages that it reads
///

| Your pages | Model | What you get |
|---|---|---|
| Swedish handwriting, 17th–19th century | [Swemotron-HTR](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr) (recommended) | The whole page in reading order: text, headings, tables |
| The same | [Swedish Lion 2024](https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2), [Swedish Lion 2026](https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char), [MiniCPM-OCR](https://huggingface.co/Gabriel/diffu-minicpm-ocr-htr) | The page line by line, with the exact place of each |
| Printed and typed, in many languages | [Nemotron](https://huggingface.co/nvidia/Nemotron-3.5-Parse) | The whole page in reading order: text, headings, tables, formulas |
| Medieval manuscripts in Latin, French, Spanish and German | [Tridis](https://huggingface.co/magistermilitum/tridis_v2_HTR_historical_manuscripts) | The page line by line, with abbreviations written out in full |

The links lead to the models' own pages, which say who made them, how well they read and what their licences are. In the
window it is **About the model**. **On a server** has the models that the server offers, also
[those of other makers](../getting-started/other-models.md). Some of them do not say where on the page their text stands.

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
in [two letters](readings.md) it got 9.4 % of the characters wrong, and Swemotron-HTR 5.8 %.

If you have a card and the browser does not use it, see [On Your Graphics Card](../getting-started/webgpu.md). To let
another computer read, see [A Server That Reads](../getting-started/server.md).

## What a model takes of your computer

A model is downloaded once, 1.4 to 2.6 GB. Use an ordinary window for that: a private one forgets the model when it is
closed, and Chrome's already after some ten minutes without use. When the app has moved to a new version of a model that
you have, **New version** stands in place of **Downloaded**. You are asked before that is downloaded, and it takes the
place of the one on your computer.

A model that is started holds its 4 to 6 GB of memory, also while it does nothing. When nothing has been read for ten
minutes ra-atr lets it go, so that your other programs can use the memory. It starts again by itself when you read. To
have the memory back at once, press **Free the memory** in the choice. To keep the model started, switch **Free the memory
after reading** off there.
