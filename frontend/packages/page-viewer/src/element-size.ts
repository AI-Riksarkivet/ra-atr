/**
 * An element's window, and its size observed in that window.
 *
 * A dock panel popped out lives in another window's document: horizon-layout mounts it there from this page's realm.
 * A `ResizeObserver` is delivered during the rendering of its own window's document (the observers are its document's),
 * so one made by this page, as Svelte's `bind:clientWidth` and `bind:offsetHeight` make theirs, tells a popout's
 * panel its size only when the page that opened it renders a frame: a page drawing nothing, or hidden behind the
 * window, renders none, and the panel keeps the size it had. The same holds for an animation frame asked of this
 * page's window. Asked of the element's own window, its size and its frames come with that window's rendering.
 */
import type { Attachment } from 'svelte/attachments';

/** The window `node` is in (this page's when it is in none). */
export function ownWindow(node: Node): Window & typeof globalThis {
	return node.ownerDocument?.defaultView ?? window;
}

/** A `ResizeObserver` of the window `node` is in. */
export function resizeObserverIn(node: Element, callback: ResizeObserverCallback): ResizeObserver {
	return new (ownWindow(node).ResizeObserver)(callback);
}

/** Which size: the element's client box (inside its borders, with its padding) or its content box (inside its
 *  padding). */
export type SizeBox = 'client' | 'content';

/** An attachment telling `report` the element's size, as `box` measures it, now and each time it changes. */
export function observeSize(
	report: (width: number, height: number) => void,
	box: SizeBox = 'client',
): Attachment<HTMLElement> {
	return (node) => {
		const read = (): void => {
			if (box === 'client') return report(node.clientWidth, node.clientHeight);
			const style = ownWindow(node).getComputedStyle(node);
			const across = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
			const down = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
			report(Math.max(0, node.clientWidth - across), Math.max(0, node.clientHeight - down));
		};
		const observer = resizeObserverIn(node, read);
		// The border box, as Svelte's own size bindings observe, so a change of padding or border is reported too.
		observer.observe(node, { box: 'border-box' });
		read();
		return () => observer.disconnect();
	};
}

/** One animation frame asked of the window `node` is in (this page's for none), and the way to take it back. */
export function frameIn(node: Node | null, callback: FrameRequestCallback): () => void {
	const view = node ? ownWindow(node) : window;
	const id = view.requestAnimationFrame(callback);
	return () => view.cancelAnimationFrame(id);
}
