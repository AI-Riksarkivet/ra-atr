/**
 * What is taken out of a note before it leaves the computer. The app's own sentences and facts hold nothing of the
 * person's, but what an error says may name a file, the address of a server or of a page, or a piece of an answer that
 * could not be read.
 */
import type { Fault } from './note.ts';

/** What the app itself is made of: the names say where in it something happened, or which part did not come. */
const OWN = /\/(?:_app|decoders|encoders|nemotron-parse|ort|pdf|selfcheck)\/.*/;
/** The models that the app fetches, and what the authors of its framework say of an error. */
const OPEN = ['huggingface.co', 'svelte.dev'];
/** That the app asks the archive is no secret; for which page, is. */
const ARCHIVE = /(?:^|\.)riksarkivet\.se$/;

function nameless(address: string): string {
	const { hostname = '', pathname = '', search = '' } = URL.parse(address) ?? {};
	const [own] = OWN.exec(pathname) ?? [];
	// Where in the file it was stands at the end, behind what else the address holds.
	if (own) return own + (/(?::\d+){1,2}$/.exec(search)?.[0] ?? '');
	if (OPEN.includes(hostname)) return hostname + pathname;
	return ARCHIVE.test(hostname) ? `<${hostname}>` : '<address>';
}

const RULES: readonly [RegExp, string | ((found: string) => string)][] = [
	// Programs quote what they were given, and that may hold quotes itself: nothing after the first one is kept.
	[/"[\s\S]*$/, '"…"'],
	// A server in Python quotes otherwise. These are its names for what it was sent, a person's own prompt among it.
	[/\binput_value=[\s\S]*$/, 'input_value=…'],
	[/'(?:content|input|messages|prompt|text)':[\s\S]*$/, "'…'"],
	[/\b(?:blob|data):\S+/g, '<address>'],
	[/\b[a-z][a-z\d+.-]*:\/\/[^\s)'<>]+/gi, nameless],
	// Where a file is on the person's computer. Its name may have blanks in it.
	[
		/(?:\b[a-z]:\\|\\\\|\/(?:home|Users|root|tmp|var|mnt|media|run|opt|srv|private|Volumes)\/).*?(?= with error|: |'|$)/gim,
		'<file>',
	],
	[/(?<=\bpath: ).*?(?= with error|$)/gm, '<file>'],
	[/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '<address>'],
	[/\b(?:localhost|[\w-]+\.local)(?::\d+)?\b/gi, '<address>'],
];

export const withoutNames = (text: string): string =>
	RULES.reduce((left, [what, instead]) => left.replace(what, instead as string), text);

/** What may be told of an error elsewhere. */
export const leaving = ({ type, message, stack }: Fault): Fault => ({
	type,
	message: withoutNames(message),
	...(stack && { stack: withoutNames(stack) }),
});
