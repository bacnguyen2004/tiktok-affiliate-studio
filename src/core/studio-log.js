/** Shared Studio run log in chrome.storage.session */

const KEY = "studioLog";
const MAX = 120;

export async function appendStudioLog(line, level = "info") {
  const text = String(line || "").trim();
  if (!text) return;
  const entry = {
    at: new Date().toISOString().slice(11, 19),
    level,
    text: text.slice(0, 500),
  };
  try {
    const bag = await chrome.storage.session.get(KEY);
    const rows = Array.isArray(bag[KEY]) ? bag[KEY] : [];
    rows.push(entry);
    await chrome.storage.session.set({ [KEY]: rows.slice(-MAX) });
  } catch {
    /* ignore */
  }
}

export async function clearStudioLog() {
  try {
    await chrome.storage.session.set({ [KEY]: [] });
  } catch {
    /* ignore */
  }
}

export function formatStudioLog(rows = []) {
  return rows.map((row) => `[${row.at || "--:--:--"}] ${row.text}`).join("\n");
}
