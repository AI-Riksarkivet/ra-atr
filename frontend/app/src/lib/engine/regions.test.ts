import { describe, expect, it } from 'vitest';
import type { ImageDocument, Line, LineGroup, Rect } from '#lib/types.ts';
import { addGroup } from '#lib/reader-document.ts';
import { frameOf, givingWay, makeRoom } from './regions.ts';

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

function pageOf(groups: LineGroup[], lines: Line[]): ImageDocument {
	return {
		id: 'page-1',
		volumeId: 'volume',
		pageNumber: 1,
		imageUrl: '',
		imageSize: { width: 1000, height: 1000 },
		lines,
		groups,
		lineCounter: 100,
		groupCounter: 100,
	} as ImageDocument;
}

const line = (id: number, at: Rect): Line => ({
	id,
	bbox: { ...at, confidence: 1 },
	text: `${id}`,
	confidence: 0.9,
	complete: true,
});

/** A page with groups of one line each, as high and as wide as its group. */
const linesPage = (blocks: { id: string; at: Rect }[]): ImageDocument =>
	pageOf(
		blocks.map(({ id, at }, i) => ({
			id,
			name: id,
			lineIds: [i],
			collapsed: false,
			rect: at,
		})),
		blocks.map(({ at }, i) => line(i, at)),
	);

/** A line of a page reader's block, whose place is that of its one word; null for one that is not known. */
const word = (id: number, at: Rect | null, block: Rect): Line => ({
	...line(id, block),
	words: [{ text: `${id}`, bbox: at ?? rect(0, 0, 0, 0) }],
});

/** A block that a page reader wrote, with a line at each of the places. */
function readerPage(places: (Rect | null)[], more: Partial<LineGroup> = {}): ImageDocument {
	const at = rect(100, 100, 600, 100 * places.length);
	const block: LineGroup = {
		id: 'group-1',
		name: 'Text 1',
		blockClass: 'Text',
		reader: true,
		model: 'reader',
		readId: 'read-1',
		lineIds: places.map((_, i) => i),
		collapsed: false,
		rect: at,
		...more,
	};
	const page = pageOf(
		[block],
		places.map((place, i) => word(i, place, at)),
	);
	page.reads = [{ id: 'read-1', rect: at, whole: true, status: 'done', groupIds: ['group-1'] }];
	return page;
}
/** Four lines, one under the other. */
const four = [0, 1, 2, 3].map((i) => rect(100, 100 + 100 * i, 600, 60));
/** A frame round the second of them. */
const second = rect(80, 190, 640, 90);

/** What the reading of a region brings, as the page reader leaves it on the page. */
function bring(page: ImageDocument, ids: number[], at: Rect, more: Partial<LineGroup> = {}): void {
	addGroup(page, {
		id: 'group-50',
		name: 'Text 50',
		blockClass: 'Text',
		reader: true,
		model: 'reader',
		readId: 'read-2',
		lineIds: ids,
		collapsed: false,
		rect: at,
		...more,
	});
	page.lines.push(...ids.map((id) => word(id, at, at)));
	page.reads?.push({
		id: 'read-2',
		rect: at,
		whole: false,
		status: 'done',
		groupIds: ['group-50'],
	});
}

const names = ({ groups }: ImageDocument): string[] => groups.map(({ id }) => id);
const text = ({ groups }: ImageDocument): number[][] => groups.map(({ lineIds }) => lineIds);

/** Read a region of the page: `read` puts on it what it brings. */
function readRegion(page: ImageDocument, at: Rect, read: () => void): void {
	const room = makeRoom(page, at);
	read();
	room.close();
}

describe('a region that is about to be read', () => {
	it('takes the lines centred in it, and the groups that are left empty', () => {
		const page = linesPage([
			{ id: 'above', at: rect(0, 0, 400, 50) },
			{ id: 'inside', at: rect(0, 100, 400, 50) },
			{ id: 'below', at: rect(0, 300, 400, 50) },
		]);
		makeRoom(page, rect(0, 90, 500, 80));
		expect(names(page)).toEqual(['above', 'below']);
		expect(page.lines.map(({ id }) => id)).toEqual([0, 2]);
	});

	it('leaves a line that it only touches', () => {
		const page = linesPage([{ id: 'line', at: rect(0, 100, 400, 50) }]);
		makeRoom(page, rect(0, 140, 500, 80));
		expect(names(page)).toEqual(['line']);
	});

	it('leaves the other lines of a group, which is only as large as they are then', () => {
		const page = pageOf(
			[{ id: 'group', name: '', lineIds: [0, 1], collapsed: false, rect: rect(0, 0, 400, 150) }],
			[line(0, rect(0, 0, 400, 50)), line(1, rect(0, 100, 300, 50))],
		);
		// Its middle lies above the group.
		makeRoom(page, rect(0, -100, 500, 160));
		expect(page.groups).toMatchObject([{ lineIds: [1], rect: rect(0, 100, 300, 50) }]);
	});

	it('takes of a page reader’s block only the lines whose words stand in it', () => {
		const page = readerPage(four);
		expect(givingWay(page, second).lines.map(({ id }) => id)).toEqual([1]);
		makeRoom(page, second);
		expect(text(page)).toEqual([[0], [2, 3]]);
	});

	it('takes a line whose place is not known with those that it stands between', () => {
		const [a, , c, d] = four;
		expect(givingWay(readerPage([a, null, c, d]), rect(80, 90, 640, 290)).lines).toHaveLength(3);
		expect(givingWay(readerPage([a, null, c, d]), rect(80, 290, 640, 90)).lines).toHaveLength(1);
	});

	it('takes the whole block where no line’s place is known, and says so', () => {
		const page = readerPage([null, null, null]);
		expect(givingWay(page, second).whole?.id).toBe('group-1');
		makeRoom(page, second);
		expect([names(page), page.lines]).toEqual([[], []]);
	});

	it('takes a block that it holds, and there is nothing to say of that', () => {
		const page = readerPage([null, null, null]);
		const { lines, whole } = givingWay(page, page.groups[0].rect!);
		expect([lines.length, whole]).toEqual([3, undefined]);
		// Even a line that is thought to stand elsewhere.
		const odd = readerPage([rect(100, 900, 600, 60), ...four.slice(1)]);
		expect(givingWay(odd, odd.groups[0].rect!).lines).toHaveLength(4);
	});
});

describe('the frame that a block is read again in', () => {
	const drawn = rect(80, 480, 700, 400);
	const box = rect(100, 500, 500, 300);
	/** A page that was read, with a block below that a person drew the frame for. */
	const page = (more: Partial<LineGroup> = {}): ImageDocument => {
		const page = readerPage(four);
		bring(page, [100], box, more);
		page.reads![1].rect = drawn;
		return page;
	};
	const frame = (page: ImageDocument, i: number) => frameOf(page, page.groups[i]);

	it('is the one that a person drew, which may hold more than the model wrote', () => {
		expect(frame(page(), 1)).toEqual(drawn);
	});

	it('is its own box where the page was read as a whole, or the person gave it another since', () => {
		const whole = readerPage(four);
		whole.reads![0].rect = rect(0, 0, 1000, 1000);
		expect(frame(whole, 0)).toEqual(whole.groups[0].rect);
		expect(frame(page({ reshaped: true }), 1)).toEqual(box);
		expect(frame(linesPage([{ id: 'lines', at: box }]), 0)).toEqual(box);
	});

	it('is its own box where another line stands in the drawn one', () => {
		const more = page();
		more.groups[0].lineIds.push(4);
		more.lines.push(word(4, rect(100, 830, 600, 30), more.groups[0].rect!));
		expect(frame(more, 1)).toEqual(box);
	});

	it('keeps its name and place, and takes the box that comes of it', () => {
		const own = page({ name: 'Accounts' });
		own.groups.reverse();
		const table = rect(81, 481, 698, 398);
		readRegion(own, drawn, () => bring(own, [101], table, { id: 'group-51', name: 'Table 51' }));
		expect(names(own)).toEqual(['group-51', 'group-1']);
		expect(own.groups[0]).toMatchObject({ name: 'Accounts', rect: table });
	});
});

describe('while a region is read', () => {
	/** What stands on the page when the region's first block has come. */
	const during = (page: ImageDocument, at: Rect, more: Partial<LineGroup> = {}) => {
		let seen: { names: string[]; text: number[][]; rects: (Rect | undefined)[] } | undefined;
		readRegion(page, at, () => {
			bring(page, [100], at, { rect: undefined, ...more });
			seen = { names: names(page), text: text(page), rects: page.groups.map(({ rect }) => rect) };
		});
		expect(page.gap).toBeUndefined();
		return seen!;
	};

	it('what comes is written where it belongs, between two parts of its block', () => {
		const page = readerPage(four);
		const { names, text, rects } = during(page, second);
		expect(names).toEqual(['group-1', 'group-50', 'group-101']);
		expect(text).toEqual([[0], [100], [2, 3]]);
		// Each part is as large as its lines.
		expect(rects).toEqual([four[0], undefined, rect(100, 300, 600, 160)]);
		// And then they are one again, as large as before, though nobody has said where the new line ends.
		expect(page.groups).toMatchObject([{ id: 'group-1', lineIds: [0, 100, 2, 3] }]);
		expect(page.groups[0].rect).toEqual(rect(100, 100, 600, 400));
	});

	it('what comes is written above its block, or below it, where only lines on one side are left', () => {
		const [top, , , last] = four.map(({ y }) => rect(80, y - 10, 640, 90));
		expect(during(readerPage(four), top).text).toEqual([[100], [1, 2, 3]]);
		const page = readerPage(four);
		page.groups.push({
			...page.groups[0],
			id: 'group-2',
			lineIds: [],
			rect: rect(100, 600, 600, 90),
		});
		expect(during(page, last).names).toEqual(['group-1', 'group-50', 'group-2']);
		expect(text(page)).toEqual([[0, 1, 2, 100], []]);
	});

	it('what comes is written between the blocks that are read before and after it', () => {
		const page = linesPage([
			{ id: 'first', at: rect(0, 0, 800, 100) },
			{ id: 'gone', at: rect(0, 210, 800, 80) },
			{ id: 'last', at: rect(0, 400, 800, 100) },
		]);
		expect(during(page, rect(0, 200, 800, 100)).names).toEqual(['first', 'group-50', 'last']);
		// One that broke off before its end stays there.
		expect(names(page)).toEqual(['first', 'group-50', 'last']);
	});

	it('what comes of a block that is read again is written in its place', () => {
		const page = linesPage([
			{ id: 'body', at: rect(200, 200, 600, 700) },
			{ id: 'margin', at: rect(0, 600, 100, 100) },
			{ id: 'top', at: rect(0, 0, 800, 100) },
		]);
		expect(during(page, page.groups[1].rect!).names).toEqual(['body', 'group-50', 'top']);
	});

	it('what comes is written between the parts also where the frame reaches into the next column', () => {
		const page = readerPage(four);
		const right = rect(720, 100, 200, 400);
		page.groups.push({ id: 'right', name: '', lineIds: [9], collapsed: false, rect: right });
		page.lines.push(line(9, right));
		const { names } = during(page, rect(80, 190, 700, 90));
		expect(names).toEqual(['group-1', 'group-50', 'group-101', 'right']);
		expect(text(page)).toEqual([[0, 100, 2, 3], [9]]);
		expect(page.groups[1].rect).toEqual(right);
	});

	it('what comes of an empty place in a block is written before it, or after it', () => {
		const lines = [300, 400].map((y) => rect(100, y, 200, 60));
		const block = () => readerPage(lines, { rect: rect(100, 100, 600, 400) });
		// Above its lines, and beside them all.
		const { names } = during(block(), rect(110, 110, 180, 60));
		expect(names).toEqual(['group-50', 'group-1']);
		const beside = during(block(), rect(400, 300, 280, 160));
		expect(beside.names).toEqual(['group-1', 'group-50']);
	});

	it('what comes of a block that lies in another one is written in its place, and leaves that whole', () => {
		const page = readerPage(four);
		// Between two of its lines.
		const note = rect(420, 262, 200, 36);
		page.groups.push({ id: 'note', name: '', lineIds: [9], collapsed: false, rect: note });
		page.lines.push(line(9, note));
		expect(during(page, note).names).toEqual(['group-1', 'group-50']);
		expect(text(page)).toEqual([[0, 1, 2, 3], [100]]);
	});

	it('what comes after a block that broke off is written behind it', () => {
		const open = { name: '', lineIds: [], collapsed: false };
		const page = linesPage([{ id: 'first', at: rect(0, 0, 800, 100) }]);
		page.groups.push({ ...open, id: 'open' });
		expect(during(page, rect(0, 500, 800, 100)).names).toEqual(['first', 'open', 'group-50']);
		const only = pageOf([{ ...open, id: 'open' }], []);
		expect(during(only, rect(0, 500, 800, 100)).names).toEqual(['open', 'group-50']);
	});

	it('its block is made one again where nothing comes of it', () => {
		const page = readerPage(four);
		readRegion(page, second, () => {});
		expect(text(page)).toEqual([[0, 2, 3]]);
		expect(page.groups[0].rect).toEqual(rect(100, 100, 600, 400));
		expect(page.lines.map(({ bbox }) => bbox.h)).toEqual([400, 400, 400]);
	});

	it('its block may be removed', () => {
		const page = readerPage(four);
		readRegion(page, second, () => {
			page.groups = page.groups.filter(({ id }) => id !== 'group-1');
			bring(page, [100], second);
		});
		expect(text(page)).toEqual([[100], [2, 3]]);
	});

	it('may bring nothing of a block that is read again', () => {
		const page = linesPage([
			{ id: 'first', at: rect(0, 0, 800, 100) },
			{ id: 'second', at: rect(0, 200, 800, 100) },
		]);
		readRegion(page, page.groups[1].rect!, () => {});
		expect(names(page)).toEqual(['first']);
	});

	it('is a block that broke off before its end, and is read again', () => {
		const page = readerPage(four);
		readRegion(page, rect(0, 700, 800, 100), () =>
			bring(page, [100], rect(0, 700, 800, 100), { rect: undefined }),
		);
		readRegion(page, page.reads!.at(-1)!.rect, () =>
			bring(page, [101], rect(10, 710, 700, 60), { id: 'group-51', readId: 'read-3' }),
		);
		expect(text(page)).toEqual([[0, 1, 2, 3], [101]]);
		expect(page.groups[1].rect).toEqual(rect(10, 710, 700, 60));
	});

	it('is said to have broken off, also when what came of it is among the lines of its block', () => {
		const page = readerPage(four);
		readRegion(page, second, () => {
			bring(page, [100], second);
			page.reads!.at(-1)!.status = 'incomplete';
		});
		expect(text(page)).toEqual([[0, 100, 2, 3]]);
		expect(page.reads).toMatchObject([{ id: 'read-1' }, { id: 'read-2', status: 'incomplete' }]);
	});
});

describe('what a region brought', () => {
	it('stands in its block, in place of the lines that gave way', () => {
		const page = readerPage(four);
		readRegion(page, second, () => bring(page, [100, 101], rect(90, 195, 700, 80)));
		expect(names(page)).toEqual(['group-1']);
		expect(text(page)).toEqual([[0, 100, 101, 2, 3]]);
		// The block is as large as both, and so are its lines, whose words have the places.
		expect(page.groups[0].rect).toEqual(rect(90, 100, 700, 400));
		expect(page.lines.find(({ id }) => id === 100)?.bbox).toMatchObject(rect(90, 100, 700, 400));
		expect(page.reads?.map(({ id }) => id)).toEqual(['read-1']);
	});

	it('divides the block where another model read it', () => {
		const page = readerPage(four);
		readRegion(page, second, () => bring(page, [100], second, { model: 'other' }));
		expect(names(page)).toEqual(['group-1', 'group-50', 'group-101']);
		expect(text(page)).toEqual([[0], [100], [2, 3]]);
		expect(page.groups.map(({ name }) => name)).toEqual(['Text 1', 'Text 50', 'Text 101']);
		expect(page.groups.map(({ rect }) => rect)).toEqual([
			four[0],
			second,
			rect(100, 300, 600, 160),
		]);
		expect(page.reads).toHaveLength(2);
	});

	it('divides the block where it is a table, or more than one block', () => {
		const table = readerPage(four);
		readRegion(table, second, () => bring(table, [100], second, { blockClass: 'Table' }));
		expect(text(table)).toEqual([[0], [100], [2, 3]]);
		const more = readerPage(four);
		readRegion(more, second, () => {
			bring(more, [100], second);
			bring(more, [101], second, { id: 'group-51' });
		});
		expect(text(more)).toEqual([[0], [100], [101], [2, 3]]);
	});

	it('is a block of its own between the lines where none gave way', () => {
		const page = readerPage([four[0], four[2], four[3]]);
		readRegion(page, second, () => bring(page, [100], second));
		expect(text(page)).toEqual([[0], [100], [1, 2]]);
	});

	it('is a block of its own where it is one page of an opening that was read as one block', () => {
		const right = [0, 1, 2].map((i) => rect(550, 100 + 100 * i, 400, 60));
		const left = right.map(({ y }) => rect(50, y, 400, 60));
		const opening = () => readerPage([...left, ...right], { rect: rect(50, 100, 900, 300) });
		const [one, other] = [opening(), opening()];
		readRegion(one, rect(0, 0, 500, 500), () => bring(one, [100, 101], left[0]));
		expect(text(one)).toEqual([
			[100, 101],
			[3, 4, 5],
		]);
		expect(one.groups[1].rect).toEqual(rect(550, 100, 400, 260));
		readRegion(other, rect(500, 0, 500, 500), () => bring(other, [100, 101], right[0]));
		expect(text(other)).toEqual([
			[0, 1, 2],
			[100, 101],
		]);
	});

	it('is put in order where the block that it lay in has gone', () => {
		const page = readerPage(four);
		readRegion(page, second, () => {
			page.groups = [];
			bring(page, [100], second);
		});
		expect(names(page)).toEqual(['group-50']);
	});

	describe('that is the box of a block', () => {
		const margin = rect(0, 600, 100, 100);
		/** What stands in the margin is read before the text beside it, though that begins above it. */
		const page = () =>
			linesPage([
				{ id: 'top', at: rect(0, 0, 800, 100) },
				{ id: 'margin', at: margin },
				{ id: 'body', at: rect(200, 200, 600, 700) },
				{ id: 'foot', at: rect(0, 920, 800, 50) },
			]);

		it('keeps its place among the others, also where one before it goes along', () => {
			const own = page();
			readRegion(own, margin, () => bring(own, [100], margin));
			expect(names(own)).toEqual(['top', 'group-50', 'body', 'foot']);
			const wider = page();
			const over = rect(0, 200, 800, 700);
			wider.groups[2].rect = over;
			readRegion(wider, over, () => bring(wider, [100], over));
			expect(names(wider)).toEqual(['top', 'group-50', 'foot']);
		});

		const named = (was: Partial<LineGroup>, is: Partial<LineGroup>): string => {
			const own = page();
			Object.assign(own.groups[1], { id: 'group-7', ...was });
			readRegion(own, margin, () => bring(own, [100], margin, is));
			return own.groups[1].name;
		};
		const lines = { blockClass: undefined, name: 'Region 50' };

		it('keeps the name that a person gave it, and that of a region of lines', () => {
			expect(named({ blockClass: 'Text', name: 'Address' }, {})).toBe('Address');
			expect(named({ blockClass: 'Text', name: 'Address' }, lines)).toBe('Address');
			expect(named({ name: 'Region 7' }, lines)).toBe('Region 7');
		});

		it('stays of the kind that a person has said, unless several blocks come of it, or a table', () => {
			const read = (is: Partial<LineGroup>, ids = [100], name = 'Caption 7') => {
				const own = page();
				const said = { blockClass: 'Caption', kindByHand: true, name };
				Object.assign(own.groups[1], { id: 'group-7', ...said });
				readRegion(own, margin, () => {
					for (const id of ids) bring(own, [id], margin, is);
				});
				return own.groups
					.filter(({ id }) => id.startsWith('group-5'))
					.map(({ blockClass, kindByHand, name }) => [blockClass, kindByHand, name]);
			};
			expect(read({})).toEqual([['Caption', true, 'Caption 50']]);
			expect(read(lines)).toEqual([['Caption', true, 'Caption 50']]);
			expect(read({}, [100], 'Address')).toEqual([['Caption', true, 'Address']]);
			expect(read({}, [100, 101])).toEqual([
				['Text', undefined, 'Text 50'],
				['Text', undefined, 'Text 50'],
			]);
			const table = { blockClass: 'Table', name: 'Table 50' };
			expect(read(table)).toEqual([['Table', undefined, 'Table 50']]);
		});

		it('keeps its size where one block comes of it, and the lines of a page reader with it', () => {
			const read = (
				blocks: [number, Rect][],
				is: Partial<LineGroup> = {},
			): (Rect | undefined)[] => {
				const own = page();
				readRegion(own, margin, () => {
					for (const [id, at] of blocks) bring(own, [id], at, is);
				});
				const now = own.groups.filter(({ id }) => id.startsWith('group-5'));
				for (const { rect, reader, lineIds } of now)
					if (reader)
						expect(own.lines.find(({ id }) => id === lineIds[0])?.bbox).toMatchObject(rect!);
				return now.map(({ rect }) => rect);
			};
			const inside = rect(4, 610, 80, 70);
			expect(read([[100, inside]])).toEqual([margin]);
			// Of what broke off nobody has said where it ends.
			expect(read([[100, inside]], { rect: undefined })).toEqual([margin]);
			expect(
				read([
					[100, inside],
					[101, rect(4, 680, 80, 10)],
				]),
			).toEqual([inside, rect(4, 680, 80, 10)]);
		});

		it('is called by its kind where a page reader says that', () => {
			expect(named({ blockClass: 'Text', name: 'Text 7' }, {})).toBe('Text 50');
			expect(named({ blockClass: 'Text', name: 'Text 7' }, lines)).toBe('Region 50');
			expect(named({ name: 'Region 7' }, {})).toBe('Text 50');
		});
	});

	/** A page of the first ones, and a region in `frame` that brings the new ones. */
	const added = (blocks: { id: string; at: Rect }[], frame = blocks.at(-1)!.at): string[] => {
		const isNew = ({ id }: { id: string }) => id.startsWith('new');
		const page = linesPage(blocks.filter((block) => !isNew(block)));
		readRegion(page, frame, () => {
			for (const [i, { id, at }] of blocks.filter(isNew).entries())
				bring(page, [50 + i], at, { id });
		});
		return names(page);
	};

	it('comes between the blocks that are read before and after it', () => {
		expect(
			added([
				{ id: 'first', at: rect(0, 0, 800, 100) },
				{ id: 'second', at: rect(0, 400, 800, 100) },
				{ id: 'new', at: rect(0, 200, 800, 100) },
			]),
		).toEqual(['first', 'new', 'second']);
	});

	it('comes first where it lies above them all', () => {
		expect(
			added([
				{ id: 'first', at: rect(0, 300, 800, 100) },
				{ id: 'new', at: rect(0, 0, 800, 100) },
			]),
		).toEqual(['new', 'first']);
	});

	it('stays together and in the order it came', () => {
		expect(
			added([
				{ id: 'first', at: rect(0, 0, 800, 100) },
				{ id: 'second', at: rect(0, 600, 800, 100) },
				{ id: 'new 1', at: rect(0, 200, 800, 100) },
				{ id: 'new 2', at: rect(0, 350, 800, 100) },
			]),
		).toEqual(['first', 'new 1', 'new 2', 'second']);
	});

	it('comes where its text stands, which can be another place than that of the frame round it', () => {
		const columns = [
			{ id: 'left', at: rect(0, 0, 380, 800) },
			{ id: 'right', at: rect(420, 0, 380, 800) },
			{ id: 'new', at: rect(20, 820, 340, 80) },
		];
		expect(added(columns)).toEqual(['left', 'new', 'right']);
		expect(added(columns, rect(0, 810, 800, 100))).toEqual(['left', 'new', 'right']);
		const wide = [...columns.slice(0, 2), { id: 'new', at: rect(0, 810, 800, 100) }];
		expect(added(wide)).toEqual(['left', 'right', 'new']);
	});

	it('is all there is where nothing was there before', () => {
		expect(added([{ id: 'new', at: rect(0, 0, 10, 10) }])).toEqual(['new']);
	});
});
