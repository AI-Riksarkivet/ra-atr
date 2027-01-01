/**
 * A page's marks (`marks.ts`) over its picture, drawn in the stage's one pass: where the model looked (`glow-layer.ts`),
 * over it by the shape renderer the blocks and lines in one layer and the words in another, then what is searched for and
 * the rectangle being drawn. Without WebGPU the same is painted on the 2D stand-in (`flat-picture.ts`).
 *
 * Pointing and choosing write a mark's 8 bytes in the style table; its geometry is packed again only when a mark
 * appeared, moved or went.
 */
import { DEFAULT_ALPHA } from '#lib/gpu/draw/default-alpha.ts';
import { DraftLayer } from '#lib/gpu/draw/draft-layer.ts';
import type { Draft } from '#lib/gpu/draw/draft.ts';
import { ShapeLayer, type ShapeFrame, type ShapeLook } from '#lib/gpu/draw/shape-layer.ts';
import type { FrameMeter } from '#lib/gpu/frame.ts';
import { NO_MASKS } from '#lib/gpu/labels/masks.ts';
import {
	FORM_BOX,
	FORM_POLYGON,
	packSegments,
	Scene,
	type Box,
	type Path,
	type ShapeRows,
} from '#lib/gpu/labels/scene.ts';
import {
	pickAt,
	PICK_TOLERANCE_PX,
	ShapeIndex,
	type PickShape,
	type PickSource,
} from '#lib/gpu/labels/shape-index.ts';
import {
	colourWord,
	STYLE_DIMMED,
	STYLE_HIDDEN,
	STYLE_HOVERED,
	STYLE_PROPOSAL,
	STYLE_SELECTED,
	STYLE_WORDS,
} from '#lib/gpu/labels/style.ts';
import type { PictureStage } from '#lib/media/image/picture.ts';
import type { Looked, Rect, Size } from '@ra-atr/document';
import { blockColour, rgbOf } from './block-colours.ts';
import { FlatPicture } from './flat-picture.ts';
import { GlowLayer, type Glows } from './glow-layer.ts';
import { Glow } from './glow.ts';
import {
	AS_DESIGNED,
	foundWords,
	isAskedFor,
	markFlags,
	NO_FOCUS,
	Placed,
	samePlace,
	standsOut,
	type CellRef,
	type Focus,
	type Found,
	type Mark,
	type MarkLook,
	type Only,
	type Shown,
	type WordRef,
} from './marks.ts';
import type { View } from './view.ts';

/** What lies under a point of the page, the smallest first: a word, the cell and the line it is in, the block round them. */
export interface PageHit {
	readonly group: string;
	readonly line: number | null;
	readonly cell: CellRef | null;
	readonly word: WordRef | null;
}

/** What is pointed at, or to be chosen or shown: a block, a line of it, or a cell or a word of the line. */
export type PageTarget = Pick<PageHit, 'group' | 'line'> & Partial<Pick<PageHit, 'cell' | 'word'>>;

/** What is drawn over a page, and how. */
export interface Drawing {
	/** The page's size, in its own pixels. */
	readonly size: Size;
	readonly marks: readonly Mark[];
	readonly placed: Placed;
	readonly focus: Focus;
	readonly shown: Shown;
	/** The part of the page that is asked for; null: all of it. */
	readonly only: Only | null;
	/** What is searched for, but for the find that is stepped to: that one is chosen. */
	readonly found: readonly Found[];
	/** Where the model that reads the page has looked so far, piece by piece; a longer list goes on from the last. */
	readonly looked: readonly Looked[];
	readonly look: MarkLook;
	/** The mark that is being pulled at, by its key. */
	readonly pulled: string | null;
}

const NOTHING_DRAWN: Drawing = {
	size: { width: 1, height: 1 },
	marks: [],
	placed: new Placed({ groups: [] }, []),
	focus: NO_FOCUS,
	shown: { regions: false, lines: false, words: false, attention: false },
	only: null,
	found: [],
	looked: [],
	look: AS_DESIGNED,
	pulled: null,
};

/** The width of an outline on the screen, in CSS pixels. */
const AREA_PX = 1.5;
const WORD_PX = 1;

const lookOf = (strokePx: number, of: 'areas' | 'words', { look }: Drawing): ShapeLook => ({
	strokePx,
	strokeAlpha: look[of].outline,
	fillAlpha: look[of].fill,
	maskAlpha: 0,
});

/** What marks are drawn in, as `0xRRGGBB`: words all in one colour, the others by the kind of their block. */
function coloursOf({ areas, words }: MarkLook): (mark: Mark) => number {
	const inWords = rgbOf(words.colour);
	return ({ kind, block }) => (kind === 'word' ? inWords : rgbOf(blockColour(block, areas)));
}

/** How strongly every word glows, of what was asked for: alone, and beside those that stand out. */
const GLOW = { alone: 0.65, beside: 0.3 };
/** How much is left of what the model looked at when it has looked at so many spots more, which is about two lines. */
const TRAIL = { left: 0.6, spots: 75 };
/** In 2D a glow lies on the writing and is not multiplied with it, so it is thinner there. */
const FLAT_GLOW = 0.6;
/** What a mark that steps back is drawn with, as `shape-layer.ts` draws it. */
const DIM_ALPHA = 0.35;

/** The blue of what is pointed at or chosen, as `shape-layer.ts` draws it. */
const FOCUS_RGB = 0x3b82f6;
const MARKED = {
	stroke: FOCUS_RGB,
	strokeAlpha: 1,
	width: AREA_PX,
	fill: FOCUS_RGB,
	fillAlpha: 0.14,
};

const NOTHING = packSegments([]);
const NO_EDITS: ReadonlyMap<number, unknown> = new Map();

/** Marks one layer draws, with how each is drawn now. */
class MarkSet implements ShapeRows {
	marks: readonly Mark[] = [];
	look: ShapeLook;
	readonly #scene = new Scene();
	#style = new Uint32Array(0);

	constructor(look: ShapeLook) {
		this.look = look;
	}

	get numRows(): number {
		return this.marks.length;
	}

	form(i: number): number {
		return this.marks[i]!.outline ? FORM_POLYGON : FORM_BOX;
	}

	box(i: number, out: Box): void {
		Object.assign(out, this.marks[i]!.box, { rotation: 0 });
	}

	path(i: number, out: Path): void {
		out.values = this.marks[i]!.outline ?? [];
		out.start = 0;
		out.end = out.values.length;
	}

	set(marks: readonly Mark[]): void {
		const before = this.marks;
		this.marks = marks;
		if (marks.length === before.length && marks.every((mark, i) => samePlace(mark, before[i]!)))
			return;
		this.#scene.rebuild(this, NO_EDITS);
		this.#scene.cutFills();
		this.#style = new Uint32Array(marks.length * STYLE_WORDS);
	}

	/** Draw every mark in the colour and in the way that these say. */
	restyle(colourOf: (mark: Mark) => number, flagsOf: (mark: Mark) => number): void {
		this.marks.forEach((mark, i) => {
			this.#style[i * STYLE_WORDS] = colourWord(colourOf(mark));
			this.#style[i * STYLE_WORDS + 1] = flagsOf(mark);
		});
	}

	flags(i: number): number {
		return this.#style[i * STYLE_WORDS + 1]!;
	}

	readonly frame = (): ShapeFrame => ({
		base: this.#scene.base,
		delta: this.#scene.delta,
		baseFill: this.#scene.baseFill,
		deltaFill: this.#scene.deltaFill,
		links: NOTHING,
		tracks: NOTHING,
		playhead: 0,
		style: this.#style,
		rows: this.marks.length,
		restyled: null,
		masks: NO_MASKS,
	});
}

export class PageMarks {
	readonly #picture: PictureStage | FlatPicture;
	readonly #areas = new MarkSet(lookOf(AREA_PX, 'areas', NOTHING_DRAWN));
	readonly #words = new MarkSet(lookOf(WORD_PX, 'words', NOTHING_DRAWN));
	readonly #layers: { set: MarkSet; layer: ShapeLayer }[] = [];
	readonly #remove: (() => void)[] = [];
	#glowing: GlowLayer | null = null;
	/** What glows now, and the words that stand out in it. */
	#glows: (Glows & { readonly words: readonly Mark[] }) | null = null;
	#draft: Draft | null = null;
	/** Regions that are read, and the one being drawn. */
	#regions: readonly Rect[] = [];
	#drawing = NOTHING_DRAWN;
	#index: ShapeIndex | null = null;

	constructor(picture: PictureStage | FlatPicture, meter: FrameMeter | null) {
		this.#picture = picture;
		if (picture instanceof FlatPicture) {
			this.#remove.push(picture.addPainter((context, view) => this.#paint(context, view)));
			return;
		}
		const glowing = (this.#glowing = new GlowLayer());
		const dim = picture.addLayer(glowing);
		this.#remove.push(() => {
			dim();
			glowing.close();
		});
		for (const [name, set] of [
			['page', this.#areas],
			['words', this.#words],
		] as const) {
			const layer = new ShapeLayer({
				name,
				look: set.look,
				produce: set.frame,
				requestDraw: () => picture.requestDraw(),
				meter: () => meter,
				masksLost: () => {},
			});
			this.#layers.push({ set, layer });
			const remove = picture.addLayer(layer);
			this.#remove.push(() => {
				remove();
				layer.close();
			});
		}
		const drafts = new DraftLayer();
		this.#draft = drafts.draft();
		const remove = picture.addLayer(drafts);
		this.#remove.push(() => {
			remove();
			drafts.close();
		});
	}

	show(asked: Drawing): void {
		const { marks, placed, only, look } = asked;
		const attention = asked.shown.attention && look.attention.glow > 0;
		const focus = placed.onPage(asked.focus);
		const drawing = { ...asked, focus, shown: { ...asked.shown, attention } };
		if (marks !== this.#drawing.marks) {
			this.#index = null;
			this.#areas.set(marks.filter((mark) => mark.kind !== 'word'));
			this.#words.set(marks.filter((mark) => mark.kind === 'word'));
		}
		this.#glow(drawing);
		this.#drawing = drawing;
		this.#areas.look = lookOf(AREA_PX, 'areas', drawing);
		this.#words.look = lookOf(WORD_PX, 'words', drawing);
		for (const { set, layer } of this.#layers) layer.setLook(set.look);
		const showing = {
			focus,
			shown: drawing.shown,
			placed,
			only,
			hidden: new Set(look.areas.hidden),
			found: foundWords(asked.found),
			pulled: asked.pulled,
		};
		const colourOf = coloursOf(look);
		for (const set of [this.#areas, this.#words])
			set.restyle(colourOf, (mark) => markFlags(mark, showing));
		this.#outline();
	}

	/** Outline the regions that are read, and the one being drawn. */
	outline(regions: readonly Rect[]): void {
		if (regions.length === 0 && this.#regions.length === 0) return;
		this.#regions = regions;
		this.#outline();
	}

	#outline(): void {
		this.#draft?.clear();
		for (const { rect, style } of this.#outlines())
			this.#draft?.rect(rect.x, rect.y, rect.w, rect.h, style);
		this.#picture.requestDraw();
	}

	/** The rectangles that are drawn over every mark. */
	#outlines(): { rect: Rect; style: typeof MARKED }[] {
		const { found, shown, look } = this.#drawing;
		const colour = rgbOf(look.found.colour);
		const style = { stroke: colour, strokeAlpha: look.found.outline, width: AREA_PX, fill: colour };
		// A find glows where that is what is shown, and else is boxed in.
		const lit = new Set(shown.attention ? this.#glows?.words.map(({ key }) => key) : []);
		const boxes = found.filter((find) => !find.word || !foundWords([find]).isSubsetOf(lit));
		return [
			...boxes.map((find) => ({
				rect: find.rect,
				style: {
					...style,
					stroke: find.isLit ? FOCUS_RGB : colour,
					fillAlpha: find.isRegion ? AS_DESIGNED.areas.fill : look.found.fill,
				},
			})),
			...this.#regions.map((rect) => ({ rect, style: MARKED })),
		];
	}

	/** The words whose glow stands out: what the person points at, has chosen or asks for, and what was found. */
	#lit({ marks, focus, only, found }: Drawing): Mark[] {
		const words = foundWords(found);
		return marks.filter(
			(mark) =>
				mark.looked && (words.has(mark.key) || standsOut(mark, focus) || isAskedFor(mark, only)),
		);
	}

	/** Bring the glows from what is drawn to `next`. */
	#glow(next: Drawing): void {
		const { size, looked, shown, look } = next;
		const { colour, glow: strongest } = look.attention;
		const read = looked.length > 0 && strongest > 0;
		if (!read && !shown.attention) {
			this.#glows = null;
			this.#glowing?.set(null);
			return;
		}
		const { size: before } = this.#drawing;
		const held = before.width === size.width && before.height === size.height ? this.#glows : null;
		const [every, lit] = held ? [held.every, held.lit] : [new Glow(size), new Glow(size)];
		const words = read ? [] : this.#lit(next);
		if (read) this.#glowOn(every, lit, looked, held ? this.#drawing.looked : []);
		else this.#glowOf(every, lit, next, words, held?.words);
		const isLit = read ? !matchMedia('(prefers-reduced-motion: reduce)').matches : words.length > 0;
		// The rest steps back for what is asked for. For what is pointed at it stays as it is: it would go dark and bright
		// again with every word that the pointer passes.
		const isAsked = next.found.length > 0 || next.only !== null;
		const strength = {
			every: (read || isAsked ? GLOW.beside : GLOW.alone) * strongest,
			lit: isLit ? strongest : 0,
		};
		this.#glows = { every, lit, words, colour: rgbOf(colour), strength };
		this.#glowing?.set(this.#glows);
	}

	/** Light up what the model has looked at since `before`, over what it has read, which stays faintly lit. */
	#glowOn(every: Glow, lit: Glow, looked: readonly Looked[], before: readonly Looked[]): void {
		const goesOn = before.length > 0 && before[0] === looked[0];
		if (!goesOn) for (const glow of [every, lit]) glow.show([]);
		for (const piece of looked.slice(goesOn ? before.length : 0)) {
			every.add(piece);
			lit.fade(TRAIL.left ** (piece.at.length / 3 / TRAIL.spots));
			lit.add(piece);
		}
	}

	/** Every word's glow, and that of the `words` that stand out; `before`: those that did. */
	#glowOf(
		every: Glow,
		lit: Glow,
		{ marks, look }: Drawing,
		words: readonly Mark[],
		before: readonly Mark[] | undefined,
	): void {
		const { marks: drawn, looked: wasRead, look: lastLook } = this.#drawing;
		const { hidden } = look.areas;
		const afresh = !before || wasRead.length > 0;
		if (afresh || marks !== drawn || hidden !== lastLook.areas.hidden)
			every.show(
				marks.flatMap(({ looked, block }) => (looked && !hidden.includes(block) ? looked : [])),
			);
		if (afresh || words.length !== before.length || words.some((mark, i) => mark !== before[i]))
			lit.show(words.map(({ looked }) => looked!));
	}

	/** What lies at a point of the page, seen at `zoom`; null for the bare page. */
	at(x: number, y: number, zoom: number): PageHit | null {
		const { marks } = this.#drawing;
		if (marks.length === 0) return null;
		this.#index ??= new ShapeIndex(
			marks.map((mark) => mark.box.x),
			marks.map((mark) => mark.box.y),
			marks.map((mark) => mark.box.w),
			marks.map((mark) => mark.box.h),
			marks.length,
		);
		const index = this.#index;
		const source: PickSource = {
			reach: AREA_PX / 2 / zoom,
			near: (minX, minY, maxX, maxY) => index.search(minX, minY, maxX, maxY),
			shape: (i, out) => shapeOf(marks[i]!, AREA_PX / 2 / zoom, out),
		};
		const hits = pickAt(x, y, PICK_TOLERANCE_PX / zoom, source).map((i) => marks[i]!);
		const hit =
			hits.find((mark) => mark.kind === 'word') ??
			hits.find((mark) => mark.kind === 'cell') ??
			hits.find((mark) => mark.kind === 'line') ??
			hits[0];
		if (!hit) return null;
		const { group, line, cell, word } = hit;
		return {
			group,
			line,
			cell: line !== null && cell !== null ? { line, cell } : null,
			word: line !== null && word !== null ? { line, word } : null,
		};
	}

	/** The marks as the 2D stand-in shows them, in the renderer's order and colours. */
	#paint(context: CanvasRenderingContext2D, view: View): void {
		const { look, size } = this.#drawing;
		const colourOf = coloursOf(look);
		if (this.#glows) {
			const { every, lit, colour, strength } = this.#glows;
			for (const [glow, alpha] of [
				[every, strength.every],
				[lit, strength.lit],
			] as const) {
				if (alpha === 0) continue;
				context.globalAlpha = alpha * FLAT_GLOW;
				const [width, height] = [size.width * view.zoom, size.height * view.zoom];
				context.drawImage(glow.picture(colour), view.panX, view.panY, width, height);
			}
			context.globalAlpha = 1;
		}
		for (const set of [this.#areas, this.#words]) {
			const { strokePx, strokeAlpha, fillAlpha } = set.look;
			// The renderer draws the largest first, so that a small mark lies over a large one.
			const order = set.marks
				.map((mark, i) => ({ mark, i, area: mark.box.w * mark.box.h }))
				.sort((a, b) => b.area - a.area);
			for (const { mark, i } of order) {
				const flags = set.flags(i);
				if (flags & STYLE_HIDDEN) continue;
				const chosen = (flags & STYLE_SELECTED) !== 0;
				const pointedAt = (flags & STYLE_HOVERED) !== 0;
				const dim = flags & STYLE_DIMMED ? DIM_ALPHA : 1;
				const outline = pointedAt ? Math.max(strokeAlpha, DEFAULT_ALPHA.outline) : strokeAlpha;
				const colour = chosen || pointedAt ? FOCUS_RGB : colourOf(mark);
				paint(context, view, mark.outline ?? cornersOf(mark.box), {
					stroke: colour,
					fill: colour,
					width: strokePx * (chosen ? 1.5 : flags & STYLE_PROPOSAL ? 0.7 : 1),
					strokeAlpha: chosen ? 1 : outline * dim,
					fillAlpha: fillAlpha * dim,
				});
			}
		}
		for (const { rect, style } of this.#outlines()) paint(context, view, cornersOf(rect), style);
	}

	close(): void {
		for (const remove of this.#remove) remove();
		this.#remove.length = 0;
	}
}

function shapeOf(mark: Mark, reach: number, out: PickShape): boolean {
	const points = mark.outline ?? [];
	Object.assign(out, mark.box, {
		kind: mark.outline ? 'polygon' : 'box',
		points,
		start: 0,
		end: points.length,
		reach,
	} satisfies Partial<PickShape>);
	return true;
}

const cornersOf = ({ x, y, w, h }: Rect): number[] => [x, y, x + w, y, x + w, y + h, x, y + h];

function paint(
	context: CanvasRenderingContext2D,
	{ zoom, panX, panY }: View,
	points: readonly number[],
	style: typeof MARKED,
): void {
	context.beginPath();
	for (let k = 0; k < points.length; k += 2)
		context.lineTo(points[k]! * zoom + panX, points[k + 1]! * zoom + panY);
	context.closePath();
	const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
	context.fillStyle = css(style.fill);
	context.strokeStyle = css(style.stroke);
	context.lineWidth = style.width;
	context.globalAlpha = style.fillAlpha;
	context.fill();
	context.globalAlpha = style.strokeAlpha;
	context.stroke();
	context.globalAlpha = 1;
}
