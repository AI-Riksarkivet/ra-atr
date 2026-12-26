/** Puts a text on the clipboard; whether it is there now. Many chats keep the newer way from an app, and not the old. */
export async function copy(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const field = document.createElement('textarea');
		field.value = text;
		field.style.position = 'fixed';
		document.body.append(field);
		field.select();
		const isDone = document.execCommand('copy');
		field.remove();
		return isDone;
	}
}
