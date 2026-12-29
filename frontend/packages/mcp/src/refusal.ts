/** What cannot be done, in words for whoever asked: a model that has to go on from there, or a person. */
import { ArchiveError, EndpointError } from '@ra-atr/reading';

/** Says what is wrong and what would work. Its message is the answer that the caller gets. */
export class Refusal extends Error {
	override name = 'Refusal';
}

function ofArchive({ problem, asked }: ArchiveError): string {
	switch (problem) {
		case 'catalogue':
			return 'The archive’s catalogue does not answer just now. It is only needed for reference codes: an image ID such as A0065848_00010 works without it.';
		case 'pictures':
			return 'The archive’s picture server does not answer just now. Try again in a while.';
		case 'unknown':
			return `The archive has no volume with the reference code "${asked}".`;
		case 'unclear':
			return `"${asked}" is neither a reference code such as SE/RA/420422/01 nor an image ID such as A0065848_00010.`;
		case 'none':
			return `The archive has no pictures of "${asked}". Many volumes are described in its catalogue and not photographed.`;
	}
}

/** The server's address is not told: whoever asks may be anybody, and it may stand in a closed network. */
function ofModelServer({ problem, message }: EndpointError): string {
	switch (problem) {
		case 'address':
			return 'RA_ATR_MODEL_SERVER is not an address. Whoever runs this MCP server has to set it.';
		case 'key':
			return 'The model server wants a key, or another one. Whoever runs this MCP server sets it as RA_ATR_MODEL_KEY.';
		case 'busy':
			return 'The model server has too much to do right now. Try again in a minute.';
		case 'answer':
			return `The model server’s answer cannot be used: ${message}`;
		default:
			return 'The model server does not answer. Whoever runs this MCP server can see whether it is running, and whether RA_ATR_MODEL_SERVER is its address.';
	}
}

/** What the caller is told of an error; null for one that nobody has foreseen. */
export function inWords(error: unknown): string | null {
	if (error instanceof Refusal) return error.message;
	if (error instanceof ArchiveError) return ofArchive(error);
	if (error instanceof EndpointError) return ofModelServer(error);
	return null;
}
