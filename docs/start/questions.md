# Questions

## What does it cost, and do I need an account?

It costs nothing, and there are no accounts. ra-atr is
[open source](https://github.com/AI-Riksarkivet/ra-atr), made at Riksarkivet, the Swedish National Archives.

## Do my pages leave my computer?

No. The model is downloaded to your computer and reads there. The one exception is
[a server that reads](../getting-started/server.md): if you connect one, the pages go to it.

## How good is the text?

Good enough to search and to work on, and not good enough to print unread. On 174 test pages of Swedish handwriting about
5 characters in 100 were wrong. A line such as this one has 30 characters, so expect one or two wrong ones in it:

> jag får återigen göra försöket

It depends very much on the page. A clear hand in Swedish goes better, a faded page or another language worse. The model
says how sure it was of each line, and [underlines the words](first-page.md#4-find-the-other-mistakes) to look at.

## Can I trust the percentages?

They are the model's own opinion of its reading. They show well where to look first. But a word that it was sure of can be
wrong, and one that it was unsure of can be right. [Your first page](first-page.md#4-find-the-other-mistakes) has examples
of both.

## How long does a page take?

From some seconds to a few minutes. [This table](own-pages.md#5-watch-it-read) tells what to expect. ra-atr also says it for
your computer, beside each model, before you begin.

## My computer is old. Can I use it?

You can look at the examples, correct and export on any computer that runs a current browser. To read pages of your own,
about 5 GB of memory should be free. If it is slow, this helps:

- **Read only what you need.** Press ++r++ and draw a frame round a part of the page. A small part is read sooner.
- **Let it work while you do something else.** Open a whole folder and press **Read all pages**. ra-atr can tell you when
  it is done. Leave its window in sight, and it keeps the computer awake as well.
- **Close other programs** and tabs that you do not need.
- **Let another computer read.** If your workplace has one with a graphics card, it can be set up as
  [a server](../getting-started/server.md) for all of you.

[On an older computer](../getting-started/webgpu.md#on-an-older-computer) says what ra-atr does by itself.

## Where is my work kept?

In your browser, on your computer. It is there the next time you open ra-atr in the same browser. It is *not* there in
another browser, on another computer, or after you have cleared the browser's data.
[Keep your work safe](own-pages.md#keep-your-work-safe) says how to take it along.

## Can several of us work on the same pages?

One after the other: [save the volume](../guide/volumes.md#take-a-volume-along) as a file and pass it on. Not at the same
time, as ra-atr does not put the corrections of two people together.

## Which languages can it read?

The model for handwriting has learnt Swedish, above all from the 17th to the 19th century. The one for print reads many
languages. There is a third for medieval manuscripts in Latin, French, Spanish and German.
[Choose What Reads](../guide/models.md) has the list.

## Does it translate, or explain what a text means?

No. It writes down what stands on the page, with the old spelling. What the text means is for you to find out.

## Do I need the internet?

In the browser, yes: ra-atr itself comes from there. Your pages still stay on your computer. The
[desktop app](../getting-started/desktop.md) needs it only to download a model, for pages from Riksarkivet, and to see
[whether there is a newer version](../getting-started/desktop.md#when-there-is-a-newer-version).

## Something does not work

[When Something Goes Wrong](../guide/trouble.md) has what ra-atr says and what helps. Or press the question mark at the top
right in ra-atr and choose **Report a problem**.
