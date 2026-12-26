/** A task of its own after this one: what lets a frame, an input or another task run between two pieces of work. A
 *  message, not a timer, so no nested-timer clamp delays it. */
export function nextTask(): Promise<void> {
	return new Promise((resolve) => {
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = () => {
			port1.close();
			resolve();
		};
		port2.postMessage(null);
	});
}
