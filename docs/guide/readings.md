# How Much a Model Gets Wrong

**Compare readings**, in the menu beside a volume's name, shows how much each model got wrong: on all pages together, and
on each of them. For that there has to be a text that is right, the *ground truth*. In the field of that name you choose
it:

- **Imported transcriptions** are taken as right. ra-atr cannot tell whether they are. If another program made them and
  nobody has checked them, the figures say how far the two readings differ, not how much is wrong.
- **The text that came with a PDF** is not taken as right, as some program has read it. It is measured like a model, under
  the name "The PDF's own text". The same goes for **Riksarkivet's text**, which a program has read too.
- **Pages you have checked.** The model is measured by what it had read there, before your corrections.
- **None, compare with** one of the models. This shows how far the other readings differ from that one. It does not say
  which of them is wrong.

![The window "Compare readings". On two pages Swedish Lion 2024 has 9.4 % wrong characters, Swemotron-HTR 3.0 %. Below, each page has a bar for each of the two](../images/readings.webp){ width="936" height="534" loading=lazy }
/// caption
Two letters that two models have read, measured against transcriptions typed from the scans. Two pages are too few to
choose a model by
///

**Wrong characters** says how many characters are different, missing or extra, for every 100 characters of the ground
truth. This is the character error rate, CER. **Wrong words** is the same for words, the WER. One wrong character makes
the whole word wrong.

- Press a figure to see what that model had read on that page beside the ground truth, with every difference marked. If you
  press the page's name, you see the model that the list is sorted by.
- The page with the most wrong characters stands first, and the head of each column sorts the pages by that column.
- If the models have read different pages, a second block shows the pages that all of them have read. Compare the models
  there.
- If a model has read a page twice, or with different prompts, each reading has a column of its own.
- Lines that stand in another order than in the ground truth are not counted as wrong. If there are any, a switch below
  the table counts them, as the CER usually does.
- Pages of which only a part was read are left out.
- **Save as CSV** writes the figures of every page to a file for a spreadsheet, counted both ways, and with them any prompt
  of your own.
