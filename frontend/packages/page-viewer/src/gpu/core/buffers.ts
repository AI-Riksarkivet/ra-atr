/**
 * Vertex buffers a renderer grows and writes. The schema and the layout stay TypeGPU's; the bytes go straight through
 * the device's queue.
 */
import { d, type TgpuBuffer, type TgpuRoot, type TgpuVertexLayout, type VertexFlag } from 'typegpu';

/** Upload `data` into a buffer (a vertex buffer, or a storage buffer a renderer holds) from byte `at` (its start by
 *  default), byte for byte, straight through the device's queue. TypeGPU's own `write` first copies into a host-side
 *  shadow the buffer then keeps for its lifetime, a second full-size copy of every per-point array and an extra copy on
 *  every upload. */
export function writeBytes(
	root: TgpuRoot,
	buffer: { readonly buffer: GPUBuffer },
	data: ArrayBufferView,
	at = 0,
): void {
	root.device.queue.writeBuffer(buffer.buffer, at, data.buffer, data.byteOffset, data.byteLength);
}

/** The vertex buffer a layout reads. */
export type VertexBuffer<L> =
	L extends TgpuVertexLayout<infer T> ? TgpuBuffer<T> & VertexFlag : never;

/** A vertex buffer of `layout` holding `count` elements: `current` while it is large enough, else one `create` makes
 *  (and `current` destroyed). A buffer only grows, so a recolour or a reposition writes into the one it has. */
export function vertexBufferFor<T extends d.WgslArray | d.Disarray>(
	layout: TgpuVertexLayout<T>,
	current: (TgpuBuffer<T> & VertexFlag) | null,
	count: number,
	create: (schema: T) => TgpuBuffer<T> & VertexFlag,
): TgpuBuffer<T> & VertexFlag {
	// A GPU buffer is never empty: an empty one holds one element.
	const schema = layout.schemaForCount(Math.max(1, count));
	if (current && d.sizeOf(current.dataType) >= d.sizeOf(schema)) return current;
	current?.destroy();
	return create(schema);
}
