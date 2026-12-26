/**
 * The chat that shows this app: what it lets an app do, what it looks like, and what goes to and fro. The one place that
 * knows MCP Apps' library.
 */
import type { CallToolResult, ContentBlock } from '@modelcontextprotocol/client';
import {
	App,
	applyHostFonts,
	type McpUiHostCapabilities,
	type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';
import { toBase64 } from '@ra-atr/document';
import about from '../package.json' with { type: 'json' };
import type { FileToSave, Tools } from './session.svelte.ts';
import { localeFor, WORDS, type Words } from './words.ts';

/** Reading a page on a slow server takes minutes. */
const PATIENCE_MS = 15 * 60_000;

/** What of the chat's look is taken over. The rest, and its own look where it hands out none, is the app's. */
const LOOKS = {
	'--card': '--color-background-primary',
	'--popover': '--color-background-primary',
	'--background': '--color-background-secondary',
	'--foreground': '--color-text-primary',
	'--muted-foreground': '--color-text-secondary',
} as const;
const FONTS = { '--chat-font': '--font-sans', '--chat-font-mono': '--font-mono' } as const;

/** Hears of what the chat itself had read. */
export interface Hears {
	asked(args: Record<string, unknown>): void;
	answered(result: CallToolResult): void;
	cancelled(): void;
	/** The chat takes the app away. */
	closed(): void;
}

export class Chat implements Tools {
	#app = new App(
		{ name: about.name, version: about.version },
		{ availableDisplayModes: ['inline', 'fullscreen'] },
	);
	#context = $state.raw<McpUiHostContext>({});
	#can = $state.raw<McpUiHostCapabilities>({});

	/** The chat's language; the browser's, where it does not say. */
	readonly locale = $derived(localeFor(this.#context.locale ?? navigator.language));
	readonly words: Words = $derived(WORDS[this.locale]);
	readonly isFull = $derived(this.#context.displayMode === 'fullscreen');
	readonly mayBeFull = $derived(
		this.#context.availableDisplayModes?.includes('fullscreen') ?? false,
	);
	/** Whether a person can have something read from here. */
	readonly asks = $derived(this.#can.serverTools !== undefined);
	readonly saves = $derived(this.#can.downloadFile !== undefined);
	/** Whether its model is told what a person points at here, and whether it is shown that too. */
	readonly tells = $derived(this.#can.updateModelContext !== undefined);
	readonly shows = $derived(this.#can.updateModelContext?.image !== undefined);
	readonly insets = $derived(this.#context.safeAreaInsets);
	/** How high the app may be, in pixels: null where the chat gives it a height of its own. */
	readonly mostHeight = $derived.by((): number | null => {
		const room = this.#context.containerDimensions;
		if (this.isFull || (room && 'height' in room)) return null;
		return room?.maxHeight ?? Number.POSITIVE_INFINITY;
	});

	async connect(hears: Hears): Promise<void> {
		const app = this.#app;
		app.ontoolinput = ({ arguments: args = {} }) => hears.asked(args);
		app.ontoolresult = (result) => hears.answered(result);
		app.ontoolcancelled = () => hears.cancelled();
		app.onteardown = () => {
			hears.closed();
			return {};
		};
		app.onhostcontextchanged = (changed) => this.#take(changed);
		await app.connect();
		this.#can = app.getHostCapabilities() ?? {};
		this.#take(app.getHostContext() ?? {});
	}

	/** Takes over how the chat looks now. */
	#take(changed: McpUiHostContext): void {
		this.#context = { ...this.#context, ...changed };
		const { theme, styles } = this.#context;
		const root = document.documentElement;
		root.lang = this.locale;
		// It says light or dark itself only to who asks it; without that the system's choice is the best guess.
		const isDark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
		root.classList.toggle('dark', isDark);
		const given = styles?.variables ?? {};
		for (const [own, theirs] of Object.entries(LOOKS)) {
			const colour = given[theirs as keyof typeof given];
			// One that depends on light and dark cannot be mixed with others: what it is now can.
			root.style.setProperty(own, colour ? asSeen(colour) : null);
		}
		for (const [own, theirs] of Object.entries(FONTS))
			root.style.setProperty(own, given[theirs as keyof typeof given] ?? null);
		if (styles?.css?.fonts) applyHostFonts(styles.css.fonts);
	}

	call(
		name: string,
		args: Record<string, unknown>,
		signal: AbortSignal,
		onnews?: (message: string) => void,
	): Promise<CallToolResult> {
		return this.#app.callServerTool(
			{ name, arguments: args },
			{
				signal,
				timeout: PATIENCE_MS,
				onprogress: ({ message }) => message !== undefined && onnews?.(message),
			},
		);
	}

	/** Tells the model this with the person's next message, in place of what it was to be told before. */
	tell(content: ContentBlock[]): void {
		if (!this.tells) return;
		// Whether the model hears of it is not what the page depends on.
		this.#app.updateModelContext({ content }).catch(console.warn);
	}

	/** Whether the file was saved; not where the chat or the person said no. */
	async save({ name, type, bytes }: FileToSave): Promise<boolean> {
		const resource = { uri: `file:///${encodeURIComponent(name)}`, mimeType: type };
		const { isError } = await this.#app.downloadFile({
			contents: [{ type: 'resource', resource: { ...resource, blob: toBase64(bytes) } }],
		});
		return !isError;
	}

	async toggleFull(): Promise<void> {
		const { mode } = await this.#app.requestDisplayMode({
			mode: this.isFull ? 'inline' : 'fullscreen',
		});
		this.#take({ displayMode: mode });
	}
}

/** A colour as it is seen here and now: `light-dark(…)` is one of the two. */
function asSeen(colour: string): string {
	const probe = document.createElement('span');
	probe.style.color = colour;
	document.body.append(probe);
	const seen = getComputedStyle(probe).color;
	probe.remove();
	return seen;
}
