/**
 * What reaches a person who works in another window: notifications of the computer's own, and on the desktop app's icon
 * how far it is.
 */
import { isTauri } from '@tauri-apps/api/core';
import { asset } from '$app/paths';

export interface Notice {
	title: string;
	body?: string;
	/** What follows when it is pressed, once the app's window is in front. */
	onpress?: () => void;
}

/**
 * Whether the app may show them: `default` until the person has been asked. Null in a browser that has none, or not for a
 * page that did not come over a safe connection.
 */
export function mayNotify(): NotificationPermission | null {
	if (isTauri()) return 'granted';
	return isSecureContext && 'Notification' in globalThis ? Notification.permission : null;
}

/** Have the browser ask the person. It does so only when something was just pressed, and not again after a no. */
export const askToNotify = (): Promise<NotificationPermission> => Notification.requestPermission();

/** Hear of it when the person changes their mind in the browser's own settings. */
export async function watchLeave(onchange: () => void): Promise<void> {
	const leave = await navigator.permissions?.query({ name: 'notifications' }).catch(() => null);
	leave?.addEventListener('change', onchange);
}

/** Show one. The returned function takes it away again; on a Mac and on Windows the desktop app cannot. */
export const notify: (notice: Notice) => () => void = isTauri() ? notifyAsApp : notifyAsPage;

function notifyAsPage({ title, body, onpress }: Notice): () => void {
	const shown = new Notification(title, { body, icon: asset('icon.png') });
	shown.addEventListener('click', () => {
		window.focus();
		onpress?.();
	});
	return () => shown.close();
}

/** What follows when each is pressed: the first one's at 0. */
const presses: Notice['onpress'][] = [];
let listening: Promise<unknown> | undefined;

/** Its window comes to the front by itself (src-tauri/src/window.rs). */
function notifyAsApp({ title, body, onpress }: Notice): () => void {
	const id = presses.push(onpress);
	const shown = import('@tauri-apps/plugin-notification').then(async (plugin) => {
		// Only of what is shown while somebody listens is it told that it was pressed.
		listening ??= plugin.onAction(({ notification }) => presses[(notification?.id ?? 0) - 1]?.());
		await listening;
		plugin.sendNotification({ id, title, body });
		return plugin;
	});
	return () => void shown.then(({ removeActive }) => removeActive([{ id }]));
}

/**
 * Show on the app's icon how much is done, from 0 to 1, of what a person waits for, and whether that waits itself; null
 * for nothing. Not in a browser, whose icon it is not.
 */
export const showProgress = isTauri() ? progressOnIcon : undefined;

async function progressOnIcon(share: number | null, waits: boolean): Promise<void> {
	const { getCurrentWindow, ProgressBarStatus } = await import('@tauri-apps/api/window');
	const { None, Normal, Paused } = ProgressBarStatus;
	await getCurrentWindow().setProgressBar(
		share === null
			? { status: None }
			: { status: waits ? Paused : Normal, progress: Math.round(share * 100) },
	);
}
