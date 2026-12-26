---
name: read-archive-pages
description: Transcribe scanned pages, handwritten or printed, and work from what was read. Use when someone wants to read, quote, translate or sum up a scan of Riksarkivet's (image ID, reference code), a picture of a page of their own, or a run of pages.
---

# Read archive pages

What `read_page` returns is a model's **reading** of a page. It is wrong here and there without looking wrong, so every quotation, date and name that you build on leads back to its scan.

## 1. Find the scan

- **An image ID with its scan** (`A0065848_00010`): read it.
- **A reference code** (`SE/KrA/0082/I/1`), or an image ID alone: that is a whole volume. `list_scans` gives the numbers of its scans.
- **A name, a place, a subject:** search with Riksarkivet's own MCP server (`ra-mcp`) where it is connected, else ask for the reference code.
- **The user's own picture:** call `open_reader`, and they drop it there; what is read in it is told to you. A picture that is attached to the chat does not reach this server. Without `open_reader`, the picture has to lie in a folder that the server may read: `list_scans` without a source names what is there.

Done when you know which scans to read.

## 2. Read them

One scan a call, in the volume's order. Text runs on from the left page to the right one and over to the next scan: where a passage that matters begins or ends in the middle, read the neighbour too.

Done when every scan that was asked for is read, or named as one that could not be.

## 3. Work from the reading

- **`[?]`** stands behind a word that the model doubted. Keep it in a quotation. A better guess of yours stands beside the word, as yours.
- **A word without `[?]`** can be wrong too, names and figures above all. Where the answer hangs on one, say which, and have the user look at it on the page.
- **`¬`** at the end of a line: the word goes on in the next line. Join it where you quote running text.
- **Spelling** is quoted as it was read (`hwarföre`, `swarade`). A translation or today's spelling stands beside it.
- **The source** goes with every quotation: the volume's title and reference code, and the page's name (`A0065848_00010_left`).
- **A name or word that is looked for** goes into `find`, in today's spelling: old ones are found too. Where it is not in the text, ask once more with `~` behind it (`Nils~`): that finds similar words, since a letter may have been misread. Most of them are other words, so read each in its line before you take it for the one that was meant.
- **What is missing** is said above the text, and where it breaks off. Pass it on.

## 4. Show the place

Where the chat shows the reader, the answer ends with the reader's name, and `show_in_reader` takes the user to a place in it. Show the passage that your answer rests on: `find` with its words as they were read marks them on the page and in the text. Another scan of the same volume opens there too, and its text comes back to you. The user sees the page move, so show one place an answer.

What the user clicks or marks in the reader comes to you with their next message, with a picture of it: "this word" is that one.

Without a reader, name the scan, the page and the line.

## 5. When it cannot be read

The answer says why, in words for the user. If the model server has too much to do, try once more after a minute. Whatever concerns its address, its key or whether it runs is for the person who runs this server: pass the words on and stop there.
