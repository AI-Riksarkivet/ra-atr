# Import a Transcription

The text of a page may exist already: made in another program such as Transkribus, or typed by hand. ra-atr takes it as
PAGE XML, ALTO or plain text. You can search, correct and export it like any other text, and compare it with what a model
reads.

- **Together with the pictures.** Open the folder or the ZIP file that holds both. The pages open with their text, and
  nothing has to be read. The ZIP file that Transkribus exports can be opened as it is.
- **For a volume that is open.** Drop the files, their folder or a ZIP file on the window, or choose **Import transcriptions** in the
  menu beside the volume's name.
- **For one page.** Choose **Import a transcription** beside a page that is not read, or below the
  [list of its texts](compare.md#all-texts-of-a-page). The file may have any name then.

Several files find their pages by their names: `0012.xml` goes to the page whose picture is `0012.jpg`. PAGE XML and ALTO
also say in the file which picture they belong to. A notice tells which files fit no page.

![The dialog "Import transcriptions": a field to drop the files or their folder on, with the buttons "Choose files" and "Choose a folder"](../images/transcription-volume.webp){ width="552" height="402" loading=lazy }
/// caption
The dialog for a whole volume
///

A page that has a text already keeps it, and the imported one becomes another [version](compare.md) of the
page. For the page that you see, the comparison opens at once:

![A letter and its text in two columns, under "Swemotron-HTR" and "letter-1882.txt". Four of the lines differ. A notice says that letter-1882.txt is imported, with a button "Undo"](../images/transcription.webp){ width="1080" height="680" loading=lazy }
/// caption
What Swemotron-HTR read, beside a transcription that was typed from the scan. Four of the letter's 17 lines differ
///

What comes along depends on the kind of file:

| | PAGE XML | ALTO | Plain text |
| --- | --- | --- | --- |
| Where the lines stand on the page | Yes | Yes | No, and "Place not known" stands above the text |
| Baselines | Yes | No | No |
| Regions | Yes | Yes | An empty line begins a new one |
| Tags | Yes | No | No |
| Tables | Yes | From ra-atr's own files | Lines with a tab between their cells |

- Places of single words are not taken over.
- A baseline is the line that the letters stand on. Transkribus draws one for each line of text. ra-atr does not show them,
  but it keeps them, and writes them again when you [export](export.md) the page as PAGE XML. You can correct the text in
  between. If you move, divide or join a line, its baseline is left out, for it would stand in the wrong place.
- If the file was made from a picture of another shape, such as a cropped one, the text comes without its places.
- If there are several files for a page, PAGE XML is taken before ALTO, and ALTO before plain text.
