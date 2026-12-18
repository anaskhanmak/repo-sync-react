// The API exposed by electron/preload.js.
// When the page is opened in a normal browser (not Electron) it is missing.
export const api = window.repoSync || null;
