# The readings of the example pages

The app opens with a volume of examples whose pages have been read already, so that there is something to look at before
any model is downloaded. The pictures are in `frontend/app/static/examples/`, and beside each is what was read on it, in
a `.json` file of the same name.

These files are what Swemotron-HTR (`Gabriel/diffu-nemotron-parse-htr`, the revision in
`frontend/app/src/lib/reader-config.ts`) read of those pictures in this app, on a graphics card. Nothing in them is
corrected: they have mistakes, which show what to expect.

Each holds a scan as the browser keeps it (`KeptScan` in `frontend/app/src/lib/library/shelf.ts`), without what says
which scan it is. A scan of an opening has its right page in it too.

## Making them again

After a new model revision, or when the shape of what the browser keeps has changed:

1. Move the `.json` files out of `frontend/app/static/examples/`, run `make dev`, and open the app in a private window of
   a browser with WebGPU. The examples are there, unread.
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
