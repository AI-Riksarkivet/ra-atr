# Tables

## Correct a table

A table is shown as a table, and corrected cell by cell: ++tab++ takes the next cell.

**A table is easily missed.** This happens often with handwritten tables: a model may write one as plain text, or leave
out a part of it. So look at the page beside the text before you use the figures.

Sometimes a model writes a table as plain lines, one for each cell. When its lines stand beside each other on the page,
ra-atr offers **Read it as a table** above them. It then gives rows and columns, and Undo brings the lines back. The same
choice is always in the region's menu and on its frame, for a table that ra-atr does not notice.

**Look at what you get.** Often the model leaves out words when it writes the lines as a table. If more than one word in
ten is missing, ra-atr says how many, for example *12 of 80 words are missing in the table*, with **Undo** beside it. The
offer is a guess, too: a list of names can stand in columns and be no table. A closely ruled ledger with many narrow columns
is still too hard for the model.

![A page with a table of two columns. Beside it each cell stands on a line of its own, and above the lines is the button "Read it as a table"](../images/like-a-table.webp){ width="1080" height="484" loading=lazy }
/// caption
A small table made for this picture, with a line for each cell, as a model may write it
///

![A printed page with a table, two paragraphs and a heading, each in a frame of its colour. Beside it the same table with its rows and columns](../images/table.webp){ width="1080" height="680" loading=lazy }
/// caption
A page of this guide in print, read by Nemotron. The pointer is on a cell, and its place on the page is marked
///

Here the model wrote the table last, though a paragraph stands below it. [What is read
first](correct.md#what-a-region-is-and-what-is-read-first) is easily changed.

## Give it the whole window

**Enlarge**, or ++shift+t++, gives a table the whole window, with its page beside it, large enough to be read. If the table
has many columns, the page stands above it instead, so that both have the whole width. Drag the line between them to give
one of them more room.

The page moves along and marks the cell that you are in. The first row and the first column stay in view where there is
room for them.

You write as in a spreadsheet. A letter begins the cell anew, and ++enter++ opens it to be corrected. Then ++enter++
saves and goes down, and ++tab++ saves and goes on along the row. [Keys](keys.md) has the others.

To choose several cells, drag over them, or hold ++shift++ and press the arrow keys or click on the last one. A click on
the number of a row or a column chooses all of it, and ++ctrl+a++ the whole table. Above the table stands how many they
are. ++delete++ empties them, ++ctrl+c++ copies them and ++ctrl+x++ cuts them. Each of these is one step for Undo.
++esc++ lets go of them.

What you copy can be pasted into Excel, LibreOffice or Google Sheets, where it comes as cells. What you copy there can be
pasted here with ++ctrl+v++:

- It goes into the first of the chosen cells and those after and below it, over what stands there.
- If there are too few rows or columns for it, the table grows, and the app says by how much.
- If you have copied a single text, it goes into every chosen cell.

**Search the table**, or ++ctrl+f++, finds a word without leaving the table. ++enter++ goes to the next cell that has it, and
++shift+enter++ to the one before. ++esc++ brings you back to the table, in the cell that was found.

![A printed table, and beside it the same table in rows and columns. Rows 6 and 7 have a warning sign and end in grey. "Apache 2.0" stands in the first column of row 7, and is marked on the page in the third](../images/table-large.webp){ width="1360" height="820" loading=lazy }
/// caption
For this picture one row was broken in two. The page shows which column *Apache 2.0* belongs in
///

## Put rows and columns in order

A model that loses its place in a table writes rows with too many cells or too few. Such a row has a warning sign beside
its number, and the cells that it lacks are grey. The arrows beside **2 rows differ** go from one to the next. If more
than a quarter of the rows differ, the button **Enlarge** becomes a warning, **Check the table**. ra-atr only counts the
cells for that: a table without a warning can have mistakes as well.

In a volume of many pages you need not open each one to find such tables. The gallery marks these pages with the same warning
sign, and **Filter** there has [Tables to check](volumes.md#find-the-tables-that-went-wrong).

To put a row in order, click on a cell with the right button, or open **Rows and columns** (:lucide-table-2:) above the
table:

- **Move the rest of the row right** makes room for a cell that was left out, and **left** closes a gap.
- **Join with the row above** makes one row out of two halves. **Start a new row here** does the opposite.
- **Remove the rest of the row** cuts off what a model went on writing.
- Whole rows and columns can be inserted and removed.
- **Remove empty columns** removes every column that has no text in any row, all in one step.

![A menu over the table: four entries for the chosen cell, six for row 7 and four for column 1](../images/table-large-menu.webp){ width="399" height="570" loading=lazy }
/// caption
What can be done with the chosen cell, its row and its column. Here **Join with the row above** is the right one
///

Undo takes each step back. ++alt+k++ marks the row as right, and goes on to the next one in doubt.

If most of a table is wrong, **Read again** above the table has the model read that part of the page alone.
What comes out can be better or worse, and Undo brings back the table that was there.

## Save it

**Export** above an enlarged table copies it, to be pasted into Excel or another spreadsheet, or saves it as a CSV file.
[Export](export.md) on the page or in the gallery does it for all tables of a page or of a volume.
