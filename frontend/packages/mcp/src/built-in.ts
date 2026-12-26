/** What the server hands out, and has with it wherever it runs: from its sources or as one file. */
import { memorySkillFiles, SkillsExtension } from '@modelcontextprotocol/server/ext/skills';
import readArchivePages from '../skills/read-archive-pages/SKILL.md' with { type: 'text' };

/** The app's page, as `vite build` has made it; null where nobody has. */
export async function builtApp(): Promise<string | null> {
	try {
		const page = await import('../dist/reader.html', { with: { type: 'text' } });
		// Bun's types know of only one way to import a page.
		return page.default as unknown as string;
	} catch {
		return null;
	}
}

/** What an assistant is told about working with readings. */
export const skills = await SkillsExtension.load(
	memorySkillFiles({ 'read-archive-pages/SKILL.md': readArchivePages }),
	{ strict: true },
);
