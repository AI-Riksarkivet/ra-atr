import { describe, expect, it } from 'vitest';
import { Pictures } from './pictures';

const FILE = new Blob(['scan']);
const PICTURE = { width: 2, height: 1 } as ImageData;

/** A decoder that is done when it is told to. */
function slowly() {
	const { promise, resolve, reject } = Promise.withResolvers<ImageData>();
	return { pictures: new Pictures(() => promise), done: () => resolve(PICTURE), fail: reject };
}

describe('Pictures', () => {
	it('waits for a picture that is still being decoded', async () => {
		const { pictures, done } = slowly();
		pictures.add('7', FILE);
		const asked = pictures.of('7');
		done();
		expect(await asked).toBe(PICTURE);
	});

	it('tells the one who asks that a picture cannot be decoded, also later', async () => {
		const { pictures, fail } = slowly();
		pictures.add('7', FILE);
		fail(new Error('Not a picture'));
		await expect(pictures.of('7')).rejects.toThrow('Not a picture');
		await expect(pictures.of('7')).rejects.toThrow('Not a picture');
	});

	it('knows no picture that was not given, or that was taken away', async () => {
		const pictures = new Pictures(async () => PICTURE);
		await expect(pictures.of('7')).rejects.toThrow('No image data for 7');
		pictures.add('7', FILE);
		pictures.remove('7');
		await expect(pictures.of('7')).rejects.toThrow('No image data for 7');
	});
});
