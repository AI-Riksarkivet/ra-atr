/** Which model says what texts are about on this computer. */
import { SAGA, SMALL, type MeaningModel } from '@ra-atr/reading';
import { graphics, hasRoomFor } from '#lib/webgpu.ts';

/** The better one, where there is a graphics card. One that is a part of the processor is no faster than it. */
export async function suitedModel(): Promise<MeaningModel> {
	const card = await graphics();
	return typeof card === 'object' && !card.isBuiltIn ? SAGA : SMALL;
}

/** What the better one took of a card, 1.1 GB with sixteen passages at once, and some to spare. */
const ROOM = 1.5e9;

/** Asked when it is about to be loaded: a model that reads pages may have filled the card. */
export const hasRoom = async (model: MeaningModel): Promise<boolean> =>
	model === SMALL || (await hasRoomFor(ROOM));
