import { describe, expect, it } from 'vitest';
import { volumeName } from './volume-name.ts';

describe('the name of a volume that is made of files', () => {
	it('is that of its only file', () => {
		expect(volumeName(['brev.jpg'])).toBe('brev.jpg');
	});

	it('says from which number to which, where they are numbered', () => {
		expect(volumeName(['Släkten 01.jpg', 'Släkten 02.jpg', 'Släkten 03.jpg'])).toBe(
			'Släkten 01–03',
		);
		expect(volumeName(['sida 9.png', 'sida 10.png'])).toBe('sida 9–10');
		expect(volumeName(['0099.tif', '0100.tif'])).toBe('0099–0100');
	});

	it('does not say so where one is left out: it would name more than there is', () => {
		expect(volumeName(['IMG_2034.jpg', 'IMG_2036.jpg'])).toBe('IMG_2034.jpg + 1');
	});

	it('is that of the first and how many others there are, where they have nothing in common', () => {
		expect(volumeName(['brev.jpg', 'kvitto 2.jpg', 'kvitto 3.jpg'])).toBe('brev.jpg + 2');
		expect(volumeName(['bok 1.jpg', 'brev 2.jpg'])).toBe('bok 1.jpg + 1');
	});

	it('is not about a number that is no page number', () => {
		// Two of the same number, and one that no number can hold.
		expect(volumeName(['sida 1.jpg', 'sida 1.png'])).toBe('sida 1.jpg + 1');
		const [one, next] = ['12345678901234567890', '12345678901234567891'];
		expect(volumeName([`${one}.jpg`, `${next}.jpg`])).toBe(`${one}.jpg + 1`);
	});
});
