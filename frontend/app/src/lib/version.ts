/** Which ra-atr this is, and where there is more about it. */

/** As in package.json, which the desktop app has it from, too. */
export const VERSION = __APP_VERSION__;
/** The commit that it was built from, with a `+` where something had been changed since; '' where that is not known. */
export const COMMIT = __APP_COMMIT__;

export const versionText = COMMIT ? `${VERSION} (${COMMIT})` : VERSION;

export const GUIDE = 'https://ai-riksarkivet.github.io/ra-atr/getting-started/using/';
/** The page with all versions of the desktop app. */
export const RELEASES = 'https://github.com/AI-Riksarkivet/ra-atr/releases';
/** Where a problem is written down that is to be looked into. */
export const NEW_ISSUE = 'https://github.com/AI-Riksarkivet/ra-atr/issues/new';
