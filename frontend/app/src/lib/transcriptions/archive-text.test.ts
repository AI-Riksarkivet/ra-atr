/** What Riksarkivet has transcribed already comes to a page when it is opened, or to all when asked. Its server is a stand-in. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';

vi.mock('#lib/scans/scans.svelte.ts', async () => ({
	...(await vi.importActual('#lib/scans/scans.svelte.ts')),
	scans: { see: async () => {} },
}));
const toast = vi.hoisted(() =>
	Object.assign(vi.fn<(title: string) => void>(), {
		loading: vi.fn<(title: string) => void>(),
		success: vi.fn<(title: string) => void>(),
		warning: vi.fn<(title: string) => void>(),
	}),
);
vi.mock('@ui-kit/core/toast', () => ({ toast }));

const { edits } = await import('#lib/library/edits.svelte.ts');
const { library } = await import('#lib/library/library.svelte.ts');
const { FROM_ARCHIVE, originOf } = await import('#lib/library/versions.ts');
const { isTruth, nameOf } = await import('#lib/accuracy/texts.ts');
const { textName } = await import('#lib/text-names.ts');
const { takeOwnTexts } = await import('./own-text.ts');
const { archiveText } = await import('./archive-text.svelte.ts');

const size = { width: 1000, height: 1400 };
const alto = (words: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#">
<Description><MeasurementUnit>pixel</MeasurementUnit></Description>
<Layout><Page ID="p" PHYSICAL_IMG_NR="1" WIDTH="1000" HEIGHT="1400"><PrintSpace HPOS="0" VPOS="0" WIDTH="1000" HEIGHT="1400">
<TextBlock ID="b" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40"><TextLine ID="l" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40">
<String CONTENT="${words}" HPOS="100" VPOS="90" WIDTH="500" HEIGHT="40"/></TextLine></TextBlock>
</PrintSpace></Page></Layout></alto>`;

const asked = vi.fn<typeof fetch>();
const numberIn = (address: unknown): number => Number(/_(\d{5})\.xml$/.exec(String(address))![1]);
const said = ({ lines }: ImageDocument): string[] => lines.map(({ text }) => text);
const open = (pages = 3) =>
	library.addArchive({
		id: 'R0000001',
		title: 'Ett ting',
		// The archive has not transcribed the last one.
		pages: Array.from({ length: pages }, (_, i) => ({
			number: i + 1,
			size,
			...(i < pages - 1 && { hasText: true as const }),
		})),
	});

beforeEach(() => {
	for (const { id } of library.volumes.slice()) library.remove(id);
	vi.clearAllMocks();
	asked.mockReset();
	asked.mockImplementation(async (address) => new Response(alto(`Sida ${numberIn(address)}`)));
	vi.stubGlobal('fetch', asked);
});

describe('the text that the archive has of a page', () => {
	it('is fetched for the page that is opened, and for no other', async () => {
		const volume = open();
		expect(await takeOwnTexts(volume)).toBe(0);
		expect(asked).not.toHaveBeenCalled();
		const [first, second] = volume.pages;
		await archiveText.bring(first);
		expect(said(first)).toEqual(['Sida 1']);
		expect(first.lines[0].bbox).toMatchObject({ x: 100, y: 90, w: 500, h: 40 });
		expect(said(second)).toEqual([]);
		expect(edits.canUndo(first)).toBe(false);
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it('is called the archive’s, and is no ground truth: a program has read it', async () => {
		const [page] = open().pages;
		await archiveText.bring(page);
		expect(textName({ made: page.made, models: [] })).toBe('Riksarkivet’s text');
		const origin = originOf({ made: page.made, models: [] });
		expect(origin).toBe(FROM_ARCHIVE);
		expect(isTruth(origin)).toBe(false);
		expect(nameOf(origin)).toBe('Riksarkivet’s text');
	});

	it('is asked for once: who has removed it is not given it again', async () => {
		const [page] = open().pages;
		await archiveText.bring(page);
		await archiveText.bring(page);
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it('is not asked for where the archive has none', async () => {
		const page = open().pages[2];
		await archiveText.bring(page);
		expect(asked).not.toHaveBeenCalled();
	});

	it('is asked for again where the archive did not answer, and the page says so meanwhile', async () => {
		const [page] = open().pages;
		asked.mockResolvedValueOnce(new Response(null, { status: 503 }));
		await archiveText.bring(page);
		expect(archiveText.stateOf(page)).toBe('away');
		await archiveText.bring(page);
		expect(said(page)).toEqual(['Sida 1']);
		expect(archiveText.stateOf(page)).toBeNull();
	});

	it('leaves a page as it is whose file is damaged, and does not ask for that again', async () => {
		const [page] = open().pages;
		asked.mockResolvedValueOnce(new Response('<alto'));
		await archiveText.bring(page);
		expect(said(page)).toEqual([]);
		expect(archiveText.stateOf(page)).toBeNull();
	});

	it('stands among the other texts of a page that has one', async () => {
		const [page] = open().pages;
		page.groups = [{ id: 'group-1', name: 'Group 1', lineIds: [0], collapsed: false }];
		page.lines = [
			{
				id: 0,
				bbox: { x: 0, y: 0, w: 9, h: 9, confidence: 1 },
				text: 'läst',
				confidence: 1,
				complete: true,
			},
		];
		page.lineCounter = 1;
		await archiveText.bring(page);
		expect(said(page)).toEqual(['läst']);
		expect(library.versionsOf(page).map(textName)).toEqual(['Riksarkivet’s text']);
	});

	it('comes to all pages when a person asks for that, and ends where they stop it', async () => {
		const volume = open(4);
		expect(archiveText.leftIn(volume)).toHaveLength(3);
		await archiveText.bringAll(volume);
		expect(volume.pages.map((page) => said(page)[0])).toEqual([
			'Sida 1',
			'Sida 2',
			'Sida 3',
			undefined,
		]);
		expect(archiveText.leftIn(volume)).toEqual([]);
		expect(toast.success).toHaveBeenCalledOnce();

		library.remove(volume.id);
		const again = open(40);
		asked.mockClear();
		asked.mockImplementation(async () => {
			archiveText.stop(again);
			return new Response(alto('Sida'));
		});
		await archiveText.bringAll(again);
		expect(asked.mock.calls.length).toBeLessThan(10);
		expect(archiveText.leftIn(again).length).toBeGreaterThan(20);
	});

	it('gives up where the archive is away, and asks for no more than a few', async () => {
		const volume = open(40);
		asked.mockImplementation(async () => new Response(null, { status: 503 }));
		await archiveText.bringAll(volume);
		expect(asked.mock.calls.length).toBeLessThan(10);
		expect(archiveText.leftIn(volume)).toHaveLength(39);
		expect(toast.warning).toHaveBeenCalledOnce();
	});
});
