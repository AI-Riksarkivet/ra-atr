/**
 * What the zoom controls drive: a view that can be zoomed and fitted and, where it is of a still, shown at its own size.
 * The player's viewer, the labeling canvas, the atlas and the graph each hand theirs to the same controls.
 */
export interface Zoomable {
	/** Image pixels per CSS pixel: 1 is the picture at its own size. A map or a graph has no size of its own: 1 is its
	 *  fit. */
	readonly scale: number;
	zoomIn(): void;
	zoomOut(): void;
	/** Fit the whole of it to the view. */
	resetView(): void;
	/** Show the picture at its own size; absent where there is no such size. */
	actualSize?(): void;
}
