# The example pages

The app opens with a volume of examples whose pages have been read already, so that there is something to look at before
any model is downloaded. All of it is in `frontend/app/static/examples/`:

| File | What it holds |
|---|---|
| `examples.json` | What is told of each page: its title, what it is, what it is good to try, where it comes from and its licence |
| `letter-1882.jpg` and so on | The pictures |
| `small/letter-1882.jpg` and so on | A small copy of each, for the lists |
| `letter-1882.json` and so on | What was read on each |

## Changing what is told of a page

Edit `examples.json`. The app shows it at the ⓘ beside the page's number, at the top. Every text stands there in
English (`en`) and in Swedish (`sv`).

## Adding a page

1. Take a picture that everybody may use, and save it as a JPEG of at most 3,200 pixels on its longer side. Put it in the
   folder, and a copy of 440 pixels on its shorter side into `small/`, under the same name.
2. Add an entry at the end of `examples.json`. The pages go by their number in browsers that have the examples already, so
   a new one never stands between two others.
3. Read it, as [below](#making-the-readings-again).
4. Name it with its licence in `THIRD_PARTY.md`, and tell of it in `docs/start/examples.md`.
5. Run `make test`. It says what is missing or does not fit, such as another size than the picture has.

## The readings

The `.json` files of the pages are what Swemotron-HTR (`Gabriel/diffu-nemotron-parse-htr`, the revision in
`frontend/app/src/lib/reader-config.ts`) read of those pictures in this app, on a graphics card. Nothing in them is
corrected: they have mistakes, which show what to expect.

Each holds a scan as the browser keeps it (`KeptScan` in `frontend/app/src/lib/library/shelf.ts`), without what says
which scan it is. A scan of an opening has its right page in it too.

## Making the readings again

After a new model revision, or when the shape of what the browser keeps has changed:

1. Move the readings, but not `examples.json`, out of `frontend/app/static/examples/`. Run `make dev`, and open the app in
   a private window of a browser with WebGPU. The examples are there, unread.
2. Choose Swemotron-HTR under "Read with", and read all pages of the volume. Then open each page once:
   its words are laid on the ink when it is shown.
3. Run this in the console of that window. It saves a file for each scan; the browser may ask whether the page may save
   several.

   ```js
   const reading = ({ volumeId, pageNumber, name, right, ...read }) => ({
   	...read,
   	right: right && reading(right),
   });
   // Whole pixels, and three figures of what is a share.
   const short = (value) =>
   	typeof value !== 'number'
   		? value
   		: Math.abs(value) < 1
   			? Number(value.toPrecision(3))
   			: Math.round(value);
   indexedDB.open('ra-atr').onsuccess = ({ target }) => {
   	const pages = target.result.transaction('pages').objectStore('pages');
   	pages.getAll().onsuccess = ({ target }) => {
   		for (const scan of target.result.filter(({ volumeId }) => volumeId === 'examples')) {
   			const text = JSON.stringify(reading(scan), (key, value) =>
   				ArrayBuffer.isView(value) ? Array.from(value, short) : short(value),
   			);
   			const link = document.createElement('a');
   			link.download = scan.name.replace('.jpg', '.json');
   			link.href = URL.createObjectURL(new Blob([text]));
   			link.click();
   		}
   	};
   };
   ```

4. Put the files in `frontend/app/static/examples/`, open the app in a new private window, and look at each page: every
   word that is pointed at must be lit where it stands in the picture.
5. Go through what is told of the letter: its hint in `examples.json`, "Show me how it works" in the app
   (`frontend/app/src/lib/tour/`), and `docs/start/first-page.md`. All three send people to a word that the model misread.
