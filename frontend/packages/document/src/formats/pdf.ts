/**
 * A PDF of the page images with the text laid over them unseen, so that a reader can search and copy it.
 *
 * The text is written in a font made here: a Type 3 font whose every glyph is empty and half as wide as it is high,
 * with a table that says which character each code stands for. Nothing has to be embedded, and any character works.
 * Each piece of text is stretched to the width of its box, and a blank follows it: programs that go by the distance
 * between two words alone take some for one.
 */
import { zlibSync } from 'fflate';
import { pageSize, writtenBlocks } from '../blocks.ts';
import { hiddenText } from '../hidden-text.ts';
import type { Page, Rect } from '../page.ts';

/** A page's image as a JPEG, already turned the right way up, at any size. */
export interface PageImage {
	jpeg: Uint8Array;
	width: number;
	height: number;
}

/** A page is as large as its image printed at this many pixels an inch: a common setting for scanned archives. */
const DPI = 300;
const POINTS = 72 / DPI;
/** Codes 1 to 255 of a font; 0 is left out, which some readers take as the end of the text. */
const CODES = 255;
/** How far up from the bottom of a line's box its letters stand. */
const BASELINE = 0.22;
/** A glyph's width in the font, in thousandths of its size. */
const GLYPH_WIDTH = 500;
/** What a glyph fills: from its left and lower edge to its right and upper one. */
const GLYPH_BOX = `0 ${-1000 * BASELINE} ${GLYPH_WIDTH} ${1000 * (1 - BASELINE)}`;

const ascii = new TextEncoder();
const number = (value: number) => Number(value.toFixed(3)).toString();
const hex = (value: number, digits: number) => value.toString(16).padStart(digits, '0');

/** Text outside the page's content (the title): UTF-16 with its mark, in hexadecimal. */
const pdfString = (text: string) =>
	`<feff${Array.from({ length: text.length }, (_, i) => hex(text.charCodeAt(i), 4)).join('')}>`;

/** Which code of which font stands for a character: 255 to a font, in the order they are met. */
class Characters {
	#codes = new Map<string, number>();
	code(character: string): { font: number; code: number } {
		let at = this.#codes.get(character);
		if (at === undefined) this.#codes.set(character, (at = this.#codes.size));
		return { font: Math.floor(at / CODES), code: (at % CODES) + 1 };
	}
	/** The characters of each font, in the order of their codes. */
	fonts(): string[][] {
		const all = [...this.#codes.keys()];
		return Array.from({ length: Math.ceil(all.length / CODES) }, (_, f) =>
			all.slice(f * CODES, (f + 1) * CODES),
		);
	}
}

/** The operators that write `text` across `box` (image pixels on a page `height` high). */
function textAt(text: string, box: Rect, height: number, characters: Characters): string {
	const letters = [...text];
	if (letters.length === 0 || box.w <= 0 || box.h <= 0) return '';
	const size = box.h * POINTS;
	const natural = (letters.length * GLYPH_WIDTH * size) / 1000;
	const stretch = (100 * box.w * POINTS) / natural;
	const x = box.x * POINTS;
	const y = (height - box.y - box.h * (1 - BASELINE)) * POINTS;
	const runs: { font: number; codes: string }[] = [];
	for (const letter of [...letters, ' ']) {
		const { font, code } = characters.code(letter);
		const last = runs.at(-1);
		if (last?.font === font) last.codes += hex(code, 2);
		else runs.push({ font, codes: hex(code, 2) });
	}
	const shown = runs.map((run) => `/T${run.font} ${number(size)} Tf <${run.codes}> Tj`).join(' ');
	return `BT ${number(stretch)} Tz 1 0 0 1 ${number(x)} ${number(y)} Tm ${shown} ET\n`;
}

/** The file being written: numbered objects, and where each begins. */
class PdfFile {
	#parts: Uint8Array[] = [];
	#length = 0;
	#offsets: number[] = [];

	constructor() {
		// The second line holds bytes over 127, which marks the file as binary for programs that move it.
		this.#add(ascii.encode('%PDF-1.7\n'));
		this.#add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
	}
	#add(bytes: Uint8Array) {
		this.#parts.push(bytes);
		this.#length += bytes.length;
	}
	/** A number for an object that is written later. */
	reserve(): number {
		return this.#offsets.push(0);
	}
	write(id: number, body: string, stream?: Uint8Array) {
		this.#offsets[id - 1] = this.#length;
		this.#add(ascii.encode(`${id} 0 obj\n${body}\n`));
		if (stream) {
			this.#add(ascii.encode('stream\n'));
			this.#add(stream);
			this.#add(ascii.encode('\nendstream\n'));
		}
		this.#add(ascii.encode('endobj\n'));
	}
	object(body: string, stream?: Uint8Array): number {
		const id = this.reserve();
		this.write(id, body, stream);
		return id;
	}
	compressed(content: string): number {
		const bytes = zlibSync(ascii.encode(content));
		return this.object(`<< /Length ${bytes.length} /Filter /FlateDecode >>`, bytes);
	}
	end(root: number, info: number): Uint8Array<ArrayBuffer> {
		const table = this.#length;
		const rows = this.#offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`);
		this.#add(
			ascii.encode(
				`xref\n0 ${rows.length + 1}\n0000000000 65535 f \n${rows.join('')}trailer\n<< /Size ${rows.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`,
			),
		);
		const file = new Uint8Array(this.#length);
		let at = 0;
		for (const part of this.#parts) {
			file.set(part, at);
			at += part.length;
		}
		return file;
	}
}

/** Number of components in a JPEG (1 grey, 3 colour, 4 CMYK), from its frame header. */
function components(jpeg: Uint8Array): number {
	let at = 2;
	while (at + 9 < jpeg.length && jpeg[at] === 0xff) {
		const marker = jpeg[at + 1] ?? 0;
		// The frame headers are C0 to CF, except the tables among them (C4, C8, CC).
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
			return jpeg[at + 9] ?? 3;
		at += 2 + (jpeg[at + 2] ?? 0) * 256 + (jpeg[at + 3] ?? 0);
	}
	return 3;
}
const COLOURS: Readonly<Record<number, string>> = {
	1: '/DeviceGray',
	3: '/DeviceRGB',
	4: '/DeviceCMYK',
};

/** The character table of a font: what its codes stand for when text is copied or searched. */
function characterTable(characters: readonly string[]): string {
	const rows = characters.map((character, i) => {
		const units = Array.from({ length: character.length }, (_, u) =>
			hex(character.charCodeAt(u), 4),
		);
		return `<${hex(i + 1, 2)}> <${units.join('')}>`;
	});
	const blocks: string[] = [];
	// A block of the table holds at most 100 rows.
	for (let i = 0; i < rows.length; i += 100) {
		const part = rows.slice(i, i + 100);
		blocks.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`);
	}
	return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <ff>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

const pdfDate = (date: Date) => `(D:${date.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z)`;

export interface PdfOptions {
	name: string;
	now: Date;
	/** A page's image; null leaves the page white with its text unseen on it. */
	image(page: Page): Promise<PageImage | null>;
	/** The page with all that can be known of where its words stand. */
	placed(page: Page): Promise<Page>;
	onPage?(done: number): void;
}

export async function writePdf(
	pages: readonly Page[],
	{ name, now, image, placed, onPage }: PdfOptions,
): Promise<Uint8Array<ArrayBuffer>> {
	const file = new PdfFile();
	const characters = new Characters();
	const tree = file.reserve();
	const resources = file.reserve();
	const kids: number[] = [];

	for (const [index, given] of pages.entries()) {
		// One image at a time: a volume's images together would not fit in memory before they are written.
		// oxlint-disable-next-line no-await-in-loop
		const [picture, page] = await Promise.all([image(given), placed(given)]);
		const known = page.imageSize ?? picture ?? pageSize(page, writtenBlocks(page));
		const { width, height } =
			known.width > 0 && known.height > 0 ? known : { width: 2480, height: 3508 };
		const [w, h] = [number(width * POINTS), number(height * POINTS)];
		const drawn = picture
			? file.object(
					`<< /Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace ${COLOURS[components(picture.jpeg)] ?? '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.jpeg.length} >>`,
					picture.jpeg,
				)
			: null;
		const text = hiddenText(page, { width, height }).map(({ text: words, box }) =>
			textAt(words, box, height, characters),
		);
		const content = file.compressed(
			`${drawn ? `q ${w} 0 0 ${h} 0 0 cm /Image Do Q\n` : ''}3 Tr\n${text.join('')}`,
		);
		kids.push(
			file.object(
				`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font ${resources} 0 R${
					drawn ? ` /XObject << /Image ${drawn} 0 R >>` : ''
				} >> /Contents ${content} 0 R >>`,
			),
		);
		onPage?.(index + 1);
	}

	// Nothing is drawn, but it says how large a letter is: PDFium takes the letters for flat otherwise.
	const empty = file.compressed(`${GLYPH_WIDTH} 0 ${GLYPH_BOX} d1`);
	const fonts = characters.fonts().map((own, f) => {
		const table = file.compressed(characterTable(own));
		const font = file.object(
			`<< /Type /Font /Subtype /Type3 /Name /T${f} /FontBBox [${GLYPH_BOX}] /FontMatrix [0.001 0 0 0.001 0 0] /Resources << >> /CharProcs << /e ${empty} 0 R >> /Encoding << /Type /Encoding /Differences [1${' /e'.repeat(own.length)}] >> /FirstChar 1 /LastChar ${own.length} /Widths [${own.map(() => GLYPH_WIDTH).join(' ')}] /ToUnicode ${table} 0 R >>`,
		);
		return `/T${f} ${font} 0 R`;
	});
	file.write(resources, `<< ${fonts.join(' ')} >>`);
	file.write(
		tree,
		`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] >>`,
	);
	const root = file.object(`<< /Type /Catalog /Pages ${tree} 0 R >>`);
	const info = file.object(
		`<< /Title ${pdfString(name)} /Creator (RA-ATR) /CreationDate ${pdfDate(now)} >>`,
	);
	return file.end(root, info);
}
