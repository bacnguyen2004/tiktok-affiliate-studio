/** Persistent structured Studio run log (500-entry ring buffer in chrome.storage.local) */

export const STUDIO_LOG_KEY = "studioLogV3";
const LEGACY_SESSION_KEY = "studioLog";
export const STUDIO_LOG_MAX = 500;

function hasLocalStorage() {
  return typeof chrome !== "undefined" && !!chrome?.storage?.local;
}

function hasSessionStorage() {
  return typeof chrome !== "undefined" && !!chrome?.storage?.session;
}

export async function readStudioLog() {
  try {
    if (hasLocalStorage()) {
      const bag = await chrome.storage.local.get(STUDIO_LOG_KEY);
      if (Array.isArray(bag[STUDIO_LOG_KEY]) && bag[STUDIO_LOG_KEY].length) {
        return bag[STUDIO_LOG_KEY];
      }
    }
    if (hasSessionStorage()) {
      const bag = await chrome.storage.session.get(LEGACY_SESSION_KEY);
      if (Array.isArray(bag[LEGACY_SESSION_KEY])) return bag[LEGACY_SESSION_KEY];
    }
  } catch {
    /* ignore */
  }
  return [];
}

export async function appendStudioLog(line, level = "info", meta = null) {
  const text = String(line || "").trim();
  if (!text) return null;
  const now = new Date();
  const entry = {
    ts: now.toISOString(),
    at: now.toISOString().slice(11, 19),
    level: ["info", "warn", "error", "success"].includes(level) ? level : "info",
    text: text.slice(0, 600),
    ...(meta && typeof meta === "object" ? { meta } : {}),
  };
  try {
    const rows = await readStudioLog();
    rows.push(entry);
    const trimmed = rows.slice(-STUDIO_LOG_MAX);
    if (hasLocalStorage()) {
      await chrome.storage.local.set({ [STUDIO_LOG_KEY]: trimmed });
    } else if (hasSessionStorage()) {
      await chrome.storage.session.set({ [LEGACY_SESSION_KEY]: trimmed });
    }
  } catch {
    /* ignore */
  }
  return entry;
}

export async function clearStudioLog() {
  try {
    if (hasLocalStorage()) await chrome.storage.local.set({ [STUDIO_LOG_KEY]: [] });
    if (hasSessionStorage()) await chrome.storage.session.set({ [LEGACY_SESSION_KEY]: [] });
  } catch {
    /* ignore */
  }
}

export function formatStudioLog(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => {
      const lvl = row.level && row.level !== "info" ? ` [${String(row.level).toUpperCase()}]` : "";
      return `[${row.at || "--:--:--"}]${lvl} ${row.text || ""}`;
    })
    .join("\n");
}

export function exportStudioLogJson(rows = []) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: "3.0.0",
      count: Array.isArray(rows) ? rows.length : 0,
      entries: Array.isArray(rows) ? rows : [],
    },
    null,
    2,
  );
}

export function exportStudioLogText(rows = []) {
  return formatStudioLog(rows);
}
