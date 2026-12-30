// The page's content security policy as a header, for the web server to send with every file. A worker goes by the header
// that came with its script, and not by what stands in the page; and only a header can say who may show the app in a frame.
// For nginx: bun scripts/policy-header.ts <the built page> > policy.conf
import { readFileSync } from 'node:fs';

/** Besides the app's own site: a Space stands in a frame on Hugging Face's page. */
const FRAMED_BY = "frame-ancestors 'self' https://huggingface.co";

/** What the header says for a built page. The build has put the policy there (vite.config.ts), with the hash of its script. */
export function policyHeader(page: string): string {
	const [, policy] =
		/<meta http-equiv="content-security-policy" content="([^"]+)">/.exec(page) ?? [];
	// What nginx would read as the end of the text, or as a name of its own.
	if (!policy || /[\\$&\n]/.test(policy))
		throw new Error('The page has no policy that can be sent');
	return `${policy}; ${FRAMED_BY}`;
}

if (import.meta.main) {
	const policy = policyHeader(readFileSync(process.argv[2]!, 'utf8'));
	console.log(`add_header Content-Security-Policy "${policy}" always;`);
}
