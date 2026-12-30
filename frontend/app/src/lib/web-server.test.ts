import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { policyHeader } from '../../scripts/policy-header.ts';

const root = '../../';

it('has the same web server in the image and in the chart', () => {
	const settings = (path: string): string[] =>
		readFileSync(root + path, 'utf8')
			.split('\n')
			.map((line) => line.trim());
	const image = settings('.docker/nginx.conf');
	const chart = settings('charts/helm-ra-atr-v0.1.0/templates/configmap.yaml');
	const from = (lines: string[]): string =>
		lines.slice(lines.findIndex((line) => line.startsWith('map '))).join('\n');
	expect(from(chart)).toBe(from(image));
});

it('sends the policy that the build has put into the page, and says who may show it in a frame', () => {
	const page = `<head><meta http-equiv="content-security-policy" content="script-src 'self' 'sha256-a+/='"></head>`;
	expect(policyHeader(page)).toBe(
		"script-src 'self' 'sha256-a+/='; frame-ancestors 'self' https://huggingface.co",
	);
	expect(() => policyHeader('<head></head>')).toThrow('no policy');
});
