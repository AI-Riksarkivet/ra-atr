# Tables

## Correct a table

A table is shown as a table, and corrected cell by cell: ++tab++ takes the next cell. If the model wrote a table as plain
lines, choose **Read it as a table** in the region's menu or on its frame. It then gives rows and columns, and Undo
brings the lines back. A closely ruled ledger with many narrow columns is still too hard for it.

![A printed page with a table, two paragraphs and a heading, each in a frame of its colour. Beside it the same table with its rows and columns](../images/table.webp){ width="1080" height="680" loading=lazy }
/// caption
A page of this guide in print, read by Nemotron. The pointer is on a cell, and its place on the page is marked
///

Here the model wrote the table last, though a paragraph stands below it. [What is read
first](correct.md#what-a-region-is-and-what-is-read-first) is easily changed.

## Give it the whole window

**Enlarge**, or ++shift+t++, gives a table the whole window, with the page above it. The page moves along and marks the
cell that you are in. The first row and the first column stay in view where there is room for them.

You write as in a spreadsheet. A letter begins the cell anew, and ++enter++ opens it to be corrected. Then ++enter++
saves and goes down, and ++tab++ saves and goes on along the row. [Keys](keys.md) has the others.

Cells that you copy in Excel or another spreadsheet can be pasted here. They go into the chosen cell and those after and
below it. If there are too few rows or columns for them, the table grows, and the app says by how much.

![A printed table above, and the same table in rows and columns below it. Rows 6 and 7 have a warning sign and end in grey. "Apache 2.0" stands in the first column of row 7, and is marked on the page in the third](../images/table-large.webp){ width="1080" height="680" loading=lazy }
/// caption
For this picture one row was broken in two. The page shows which column *Apache 2.0* belongs in
///

## Put rows and columns in order

A model that loses its place in a table writes rows with too many cells or too few. Such a row has a warning sign beside
its number, and the cells that it lacks are grey. The arrows beside **2 rows differ** go from one to the next. If more
than a quarter of the rows differ, the button **Enlarge** becomes a warning, **Check the table**. ra-atr only counts the
cells for that: a table without a warning can have mistakes as well.

To put a row in order, click on a cell with the right button, or open **Rows and columns** (:lucide-table-2:) above the
table:

- **Move the rest of the row right** makes room for a cell that was left out, and **left** closes a gap.
- **Join with the row above** makes one row out of two halves. **Start a new row here** does the opposite.
- **Remove the rest of the row** cuts off what a model went on writing.
- Whole rows and columns can be inserted and removed.

![A menu over the table: four entries for the chosen cell, six for row 7 and three for column 1](../images/table-large-menu.webp){ width="399" height="538" loading=lazy }
/// caption
What can be done with the chosen cell, its row and its column. Here **Join with the row above** is the right one
///

Undo takes each step back. ++alt+k++ marks the row as right, and goes on to the next one in doubt.

If most of a table is wrong, **Read again** above the table has the model read that part of the page alone.
What comes out can be better or worse, and Undo brings back the table that was there.

## Save it

**Export** above an enlarged table copies it, to be pasted into Excel or another spreadsheet, or saves it as a CSV file.
[Export](export.md) on the page or in the gallery does it for all tables of a page or of a volume.
