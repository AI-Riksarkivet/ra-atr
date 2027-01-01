# On Your Graphics Card (WebGPU)

ra-atr can read pages in the browser, on the graphics card of your own computer. There is nothing to install, and no page
leaves the computer. Browsers call what makes it possible *WebGPU*.

## See whether you have it

Open ra-atr and look at the button at the top right. Beside the model's name it says **WebGPU** if the graphics card reads,
and **Processor** if it does not. **Server** means that the pages are read elsewhere.

Press the button, and the window says more. "This computer has a graphics card that the browser can use" is what you want
to read. If it says something else, look it up [below](#when-it-says-something-else).

![The window "Read with": a green mark and "This computer has a graphics card that the browser can use (NVIDIA)", and below it the models with the time for a page and the size of the download](../images/read-with.webp){ width="712" height="832" loading=lazy }
/// caption
On a computer with a graphics card that the browser can use
///

A model is a download of 1.4 to 2.6 GB, once. While it reads, it takes up to 5.8 GB of the graphics card's memory, and up to
3.9 GB on [a slow card](#on-an-older-computer) ([each model's numbers](configuration.md#what-a-model-needs)). Graphics that
are built into the processor have no memory of their own and take it from the computer's. The Swedish Lions and Tridis run
on the processor and use no graphics card.

## Which browser

Take Chrome or Edge if you can choose: both page readers are made to run fastest there. These versions and later have
WebGPU:

| | Chrome, Edge | Firefox | Safari |
|---|---|---|---|
| Windows | 113 | 141 | |
| macOS | 113 | 145 on macOS 26, 147 on older ones; Apple silicon only | 26 |
| Linux | 144 with Intel graphics from the 12th generation on, 147 with NVIDIA under Wayland, else [with options](#linux) | Not yet, only in Nightly | |
| Android | 121 on most devices with Android 12 | Not yet | |
| iPhone, iPad | | | 26 |

This is from the [overview of the group that defines WebGPU](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status),
as of October 2026, which has the exceptions too.

!!! note "Tried in one browser so far"

    We have read with a graphics card in Chromium 151, on Linux with an NVIDIA card. Firefox 162 has read a page with
    Swemotron-HTR too, but on a graphics card that was only simulated. If it does not work with yours, please
    [tell us](https://github.com/AI-Riksarkivet/ra-atr/issues).

## When it says something else

![The same window with an amber mark and "The browser has found no graphics card that it can use". Some models need minutes for a page, others say "Needs a graphics card"](../images/without-card.webp){ width="712" height="876" loading=lazy }
/// caption
The same window in a browser that has found no graphics card
///

| It says | What to do |
|---|---|
| "This browser cannot use the graphics card" | Update the browser, or take one from the table above. The [desktop app on Linux](desktop.md#on-linux) has no WebGPU |
| "The browser has found no graphics card that it can use" | Turn on graphics acceleration and start the browser again. In Chrome it is under *Settings › System*, "Use graphics acceleration when available". On Linux, see [below](#linux) |
| "The app was not opened over https" | Browsers allow this only over `https://`, or from `localhost`. Whoever runs the site has to [set it up](#if-you-run-the-site) |
| "The graphics of this computer are built into the processor" | It works, but takes a minute or more a page. If the computer has a second, larger card, see [below](#a-laptop-with-two-graphics-cards) |
| "Needs a graphics card" beside a model | Take another one, or let a [server](server.md) read |
| "The graphics card has too little free memory" | Close other tabs and programs that use the card |
| "This graphics card does not compute the model correctly" | Update the card's driver. If that does not help, take another model |
| "The model stopped working" | **Try again** starts it anew. If it happens again, update the card's driver |

A [server that reads](server.md) works from any computer, whatever graphics it has.

### Linux

Chrome uses WebGPU by itself only with the cards and versions in the table. For any other, close all of its windows and
start it with these options:

``` bash
google-chrome --enable-unsafe-webgpu --ozone-platform=x11 \
  --use-angle=vulkan --enable-features=Vulkan,VulkanFromANGLE
```

They come from the same [overview](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status), which asks for an
up-to-date driver as well. "Unsafe" means that Chrome's makers have not released WebGPU for this hardware yet. So use a
browser that is started this way for ra-atr, and not for everything else.

`chrome://gpu` says whether it worked. Under *Graphics Feature Status* it should read "WebGPU: Hardware accelerated", and
not "Software only, hardware acceleration unavailable".

### A laptop with two graphics cards

Many laptops have a small graphics unit in the processor and a larger card beside it, and Windows gives the browser the
small one. Open *Settings › System › Display › Graphics* in Windows, set the browser to "High performance", and start it
again.

## How fast it is

| Computer | Page | Time |
|---|---|---|
| NVIDIA RTX PRO 6000 | Handwritten, 32 lines, with Swemotron-HTR | 3 s |
| The same | Printed journal page, 107 lines, with Nemotron | 19 s |
| Laptop with Intel Iris Xe | Handwritten, with Swemotron-HTR. Measured by the model's author, with an earlier version | 76 to 101 s |
| No graphics card, four processor cores | Handwritten, 32 lines, with Swemotron-HTR | 2 min 15 s |

On a slow card most of the time goes into looking at the picture, before the first word is written. ra-atr measures this
when the model starts. If it would take more than 20 seconds for a full page, the page is made smaller first, to 1,536
pixels on its longer side, and says so afterwards. On 174 test pages the smaller size raised the share of wrong characters
from 5.4 to 6.2 %.

## On an older computer

A small graphics card has to draw the screen as well, and graphics that are built into the processor share its memory. So
where the card is slow, both page readers work in another way:

- **The computer stays usable.** The work is given to the card in pieces of about a twentieth of a second. Between two of
  them your screen, your mouse and other programs have their turn.
- **They take less memory.** The part of the model that looks at the picture stays on the disk, and comes onto the card a
  little at a time. The browser and the card together then take about 4 GB, and 6.5 GB on a fast card.
- **They keep less for later.** Where less than 6 GB of the card is free, a page reader gives memory back as soon as it is
  done with it, whether the card is slow or fast. The text is the same. It takes 2.4 GB on a slow card then instead of 3.6,
  but on a fast card a page takes about a third longer. ra-atr looks at that by itself when the model starts.
- **You see how far they are.** It says how much of the page the model has looked at, and in about how many minutes the
  text begins to appear.
- **Stop works at once**, also in the middle of a page.

![A letter that is being read: on its picture it says Looking at the page 33 %, and beside it In about 3 min its text begins to appear here, with a bar that is filled to a third](../images/slow-card.webp){ width="1080" height="600" loading=lazy }
/// caption
While the model looks at the page. The slow card was only simulated for this picture
///

Where there is no card and the processor reads, ra-atr leaves one or two of its cores to your other programs. When we held
it to two cores, a page took 146 seconds instead of 137, and another program beside it, which had missed every fifth
picture before, ran smoothly.

If it is still too slow, these help:

- Close other tabs and programs, above all where the graphics are built into the processor.
- Mark only the part of the page that you need, with the region tool. A smaller part is read sooner.
- Let [a server](server.md) read.

We have not tried this on an older computer yet, only on a fast card that ra-atr was made to treat as a slow one. If yours
stops responding while a page is read, please tell us with *Report a problem* in the help menu. The report says for how long
the screen stood still.

## Whether the card computes right

Some graphics drivers compute parts of these models wrongly, and the text would only look a little odd. So ra-atr first has
the card compute small samples with known results. Swemotron-HTR is published in several variants, and ra-atr takes the
fastest one that comes out right. A model that has none does not read with that card, and ra-atr says so. How this works is
in [Packs and the self-check](../architecture/readers.md#packs-and-the-self-check).

## If you run the site

- **Serve it over HTTPS.** Without it browsers offer no WebGPU, except on `localhost`.
- **Send these two headers with every file**, as the container and the Helm chart do. The models that run on the processor
  need them to use more than one of its cores.

``` http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

  Safari [does not know the second one](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Embedder-Policy#browser_compatibility)
  yet. There these models use one core.

- **Send the content security policy too**, as the container and the chart do. It tells the browser to run no script but the
  site's own. It is in the page already (`<meta http-equiv="content-security-policy">`), so a Space or another static host has it
  as well. As a header it also holds for the workers in which the models run, and says that only your own site and
  Hugging Face may show ra-atr inside a page of theirs. `bun frontend/app/scripts/policy-header.ts <index.html of the build>`
  prints it for nginx.
- **Let the browser reach** `huggingface.co`, where the models are, `lbiiif.riksarkivet.se` for the archive's
  scans, `sok.riksarkivet.se` for the texts that it has of them, and the servers of the other libraries that you open volumes from.
