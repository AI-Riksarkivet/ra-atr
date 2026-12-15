export type WorkerInMessage =
	| { type: 'load_models' }
	| { type: 'set_image'; payload: { imageData: ArrayBuffer } }
	| { type: 'add_image'; payload: { imageId: string; imageData: ArrayBuffer } }
	| { type: 'run_pipeline'; payload: { imageData: ArrayBuffer } }
	| { type: 'prioritize'; payload: { order: number[] } }
	| {
			type: 'redetect_region';
			payload: {
				imageId: string;
				regionId: string;
				x: number;
				y: number;
				w: number;
				h: number;
			};
	  }
	| { type: 'cancel_region'; payload: { regionId: string } };

export type WorkerOutMessage =
	| {
			type: 'model_status';
			payload: {
				model: string;
				status: 'downloading' | 'cached' | 'loaded';
				progress?: number;
			};
	  }
	| { type: 'segmentation'; payload: { lines: BBox[] } }
	| { type: 'token'; payload: { lineIndex: number; token: string } }
	| { type: 'beam_update'; payload: { lineIndex: number; text: string } }
	| {
			type: 'line_done';
			payload: { lineIndex: number; text: string; confidence: number };
	  }
	| { type: 'pipeline_done' }
	| { type: 'error'; payload: { message: string } }
	| { type: 'ready' }
	| { type: 'image_ready' }
	| {
			type: 'region_lines';
			payload: {
				imageId: string;
				regionId: string;
				startIndex: number;
				lines: BBox[];
			};
	  }
	| { type: 'region_done'; payload: { imageId: string; regionId: string } };

export interface Point {
	x: number;
	y: number;
}

export interface BBox {
	x: number;
	y: number;
	w: number;
	h: number;
	confidence: number;
	polygon?: Point[];
}

export type PipelineStage = 'idle' | 'loading_models' | 'segmenting' | 'transcribing' | 'done';

export interface Line {
	id: number;
	bbox: BBox;
	text: string;
	confidence: number;
	complete: boolean;
}

export interface LineGroup {
	id: string;
	name: string;
	lineIds: number[];
	collapsed: boolean;
	/** Links to in-flight region detection for cancellation */
	regionId?: string;
	/** Region bounds in image coordinates (persists until group deleted) */
	rect?: { x: number; y: number; w: number; h: number };
	/**
	 * A block written by the page reader. The model gives one rectangle a block (`rect`, once the block is
	 * closed) and no line positions: the group's lines carry the block's rectangle in `bbox`, and nothing
	 * may draw or export a position for a single line of it.
	 */
	reader?: boolean;
	/** A reader block's class as the model named it (Text, Title, Table, ...), once the block is closed. */
	blockClass?: string;
	/** The read that wrote this group (`PageRead.id`). */
	readId?: string;
}

/** One read by the page reader: the whole image, or a region the user drew, read as a page of its own. */
export interface PageRead {
	id: string;
	/** What was read, in image pixels. */
	rect: { x: number; y: number; w: number; h: number };
	whole: boolean;
	/**
	 * `reading` until the answer ends; `done`: the model ended it; `incomplete`: the token limit cut it off;
	 * `stopped`: the user stopped it; `error`: it failed (`error` says why).
	 */
	status: 'reading' | 'done' | 'incomplete' | 'stopped' | 'error';
	error?: string;
	/** After a `PageTooLarge` error: the longer side at which this page fits the GPU. */
	fitSide?: number;
	/** The longer side the image was scaled down to before it was read; unset: read as it is. */
	scaledTo?: number;
	/** The longer side the user asked for ("Read scaled down"); a repeat of this read keeps it. */
	requestedSide?: number;
	/** The group of each block of the answer, by the block's place in it. */
	groupIds: string[];
}

export interface ImageDocument {
	id: string;
	name: string;
	imageUrl: string;
	/** Kept for re-sending to worker if needed */
	imageData: ArrayBuffer;
	lines: Line[];
	lineCounter: number;
	groups: LineGroup[];
	groupCounter: number;
	/** Riksarkivet metadata for lazy loading */
	manifestId?: string;
	pageNumber?: number;
	/** True if image has not been fetched yet */
	placeholder?: boolean;
	/** The page reader's reads of this image, oldest first. */
	reads?: PageRead[];
	readCounter?: number;
	/** The image's size in pixels, known once the page reader has decoded it. */
	imageSize?: { width: number; height: number };
}
