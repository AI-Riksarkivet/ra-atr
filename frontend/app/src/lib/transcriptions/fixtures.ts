/** Files as other programs write them, for the tests of what becomes of them. */

/** PAGE XML of a picture: lines of text, each at a place from the left. Without lines it is a page with nothing on it. */
export function pageXml(
	lines: readonly (readonly [text: string, x: number])[],
	{ picture = 'other.jpg', width = 2000, height = 1000 } = {},
): string {
	const box = (x: number, y: number, w: number, h: number): string =>
		[`${x},${y}`, `${x + w},${y}`, `${x + w},${y + h}`, `${x},${y + h}`].join(' ');
	const written = lines.map(
		([text, x], i) => `<TextRegion id="r${i}"><Coords points="${box(x, 100 * i, 400, 80)}"/>
			<TextLine id="l${i}"><Coords points="${box(x, 100 * i, 400, 40)}"/>
				<TextEquiv><Unicode>${text}</Unicode></TextEquiv>
			</TextLine></TextRegion>`,
	);
	return `<?xml version="1.0" encoding="UTF-8"?>
		<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2013-07-15">
			<Page imageFilename="${picture}" imageWidth="${width}" imageHeight="${height}">${written.join('')}</Page>
		</PcGts>`;
}

/** What Transkribus writes beside its pages, about the whole of them. */
export const METS = '<?xml version="1.0"?><mets xmlns="http://www.loc.gov/METS/"><fileSec/></mets>';

/** The beginning of a JPEG of that size, which is all that is asked of one. */
export function jpeg(width: number, height: number): BlobPart {
	const size = [height >> 8, height & 255, width >> 8, width & 255];
	return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, ...size, 1, 1, 0x11, 0]);
}

export const fileOf = (name: string, ...parts: BlobPart[]): File => new File(parts, name);
