# When Something Goes Wrong

Where something goes wrong, ra-atr says there what it was and what you can do about it. For what nobody had foreseen, a
notice comes up, and **Show details** in it opens the log.

![A page beside a red box that says "A server is there, but it does not let this app in", what to do, and has two buttons: "Try again" and "Read with something else"](../images/trouble.webp){ width="1080" height="680" loading=lazy }
/// caption
The key was wrong. What to do about it stands where the text would be
///

A browser that runs out of memory closes the app without a word. When you open ra-atr the next time, it says what it was
doing then, and offers another model. What was read is kept.

## Files that are gone

ra-atr copies what you open, and that takes a while for a large folder. If files are moved or their disk is unplugged
before that, a notice says how many could not be copied, and so does the top of the window from then on. The rest of the
volume is there, and can be read.

![The gallery of a volume with six scans. The top of the window says "2 files missing", and a notice says "2 files could not be copied" and has the button "Try again"](../images/lost-files.webp){ width="1080" height="680" loading=lazy }
/// caption
Two of the files were taken away while the volume was being copied
///

Connect the disk again, or put the files back, and press **Try again**.

If you do not, or if ra-atr was closed before every file was copied, the top of the window says the next time how many
files are missing. It says the same of a [saved volume](volumes.md#take-a-volume-along) whose file has lost some of its
pictures. Press that, and **Choose files** lets you pick them once more, also together with others: ra-atr finds those that
are missing by their names, and puts each back in its place. Until then their pages are left out when the volume is read.

## Pages that cannot be shown

If a picture is damaged, or is no picture that the browser can show, its page is marked **Cannot be shown** in the gallery,
and so is one whose file is gone. Rest the pointer on the mark to see why. With **Status** in the filter you see all such
pages together. ra-atr does not try to read them: the button that reads the volume counts only the others.

- **The file is gone.** Bring it back as [above](#files-that-are-gone), and the page can be read.
- **The picture is damaged, or of a rare kind.** Open it in another program and save it as JPEG or PNG. Open that file, or
  the whole folder, anew.

A page that could not be fetched because the network was gone is not marked so. It is fetched the next time that you open
or read it.

## The log

**Help**, the question mark at the top right, has the **Log**: what the app has done and what went wrong, in this visit
and in the two before it. It also says how long a model took to start, step by step, and how long each page took: that
tells why reading is slow. It stays on your computer, and **Empty the log** removes it.

![The log, with the latest on top: a page was read, a model was started, a file was opened, the app was opened](../images/log.webp){ width="532" height="480" loading=lazy }
/// caption
A model was started, and has read one page
///

## Report a problem

**Report a problem**, in the same menu, opens an issue on GitHub that is filled in with the version of the app, the browser,
the graphics card, what reads, and the log. You see all of it first, and can leave the log out. It never holds a picture, a
text, the name of a file or an address. Once you have sent it, everyone can read it.

![The dialog "Report a problem": a field for what happened, a list of what goes along, and the button "Go on to GitHub"](../images/report.webp){ width="616" height="652" loading=lazy }
/// caption
Everything that goes along is listed, and nothing is sent before you press the button on GitHub
///

## Usage data

Whoever runs ra-atr for you may want to know how it does, and be sent usage data and errors. A notice tells you so at your
first visit. You can say no there, and later in the settings or the log. [Telemetry](../getting-started/telemetry.md) lists what is sent; it
is never a page, a text or a name.
