/**
 * EmbeddingGemma 2 on a server, behind OpenAI's API as vLLM serves it: it makes the same kind of rows as the one in the
 * browser (`picture-meaning.ts`), for computers that have no graphics card.
 */
import { apiRoot, askModel, base64, EndpointError, knock } from './asking.ts';
import { servedAt } from './endpoint.ts';
import { rowOf } from './meaning.ts';
import { PICTURE_MEANING_ROW } from './picture-meaning.ts';
import { Silence } from './silence.ts';

export interface MeaningServer {
	/** The server's address, with or without `/v1`. */
	url: string;
	key?: string | undefined;
	/** The name that the server has for the model. */
	model: string;
}

/** The first EmbeddingGemma is another model, which takes no pictures. */
const IS_IT = /embedding[-_ ]?gemma[-_ ]?2(?!\d)/i;

/** What the server at the address a person typed calls the model; it throws where that is not there. */
export async function meaningModelAt(address: string, key?: string): Promise<string> {
	const { models } = await servedAt(address, key);
	const it = models.find(({ name, root }) => IS_IT.test(name) || (root && IS_IT.test(root)));
	if (!it) throw new EndpointError('answer', 'no EmbeddingGemma 2');
	return it.name;
}

/** The row of a picture. */
export async function rowFrom(
	{ url, key, model }: MeaningServer,
	picture: Blob,
	signal: AbortSignal,
): Promise<Int8Array<ArrayBuffer>> {
	const root = apiRoot(url);
	const data = `data:${picture.type || 'image/jpeg'};base64,${await base64(picture)}`;
	const body = {
		model,
		messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: data } }] }],
		// The model's template leaves out the signs at the beginning and the end.
		add_special_tokens: true,
	};
	const silence = new Silence(knock(root, key));
	for await (const answer of askModel(`${root}/embeddings`, body, { key, signal, silence })) {
		const row = (answer as { data?: { embedding?: unknown }[] } | null)?.data?.[0]?.embedding;
		if (
			Array.isArray(row) &&
			row.length === PICTURE_MEANING_ROW.gives &&
			row.every(Number.isFinite)
		)
			return rowOf(Float32Array.from(row as number[]), PICTURE_MEANING_ROW);
	}
	throw new EndpointError('answer', 'no row');
}
