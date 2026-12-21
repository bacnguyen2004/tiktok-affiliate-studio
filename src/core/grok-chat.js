/** Text dropped into the Grok composer. No network. */

import { presenterMode } from "./content-engine.js";

export function grokAttachCharacter({ format, usesPresenter, masterPrompt }) {
  const text = String(masterPrompt || "");
  if (format === "hands" || format === "pov" || format === "product") return false;
  if (/Hands-only UGC|No on-camera presenter|Do not generate a spokesperson face|No person and no hands/i.test(text)) return false;
  if (presenterMode(format) !== "none") return true;
  return /uploaded character reference|Keep the same face/i.test(text);
}

/** Normalize saved video-chat target. Accepts grok.com or muse.ai (Meta Muse). */
export function grokChatUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const withProtocol = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withProtocol);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "grok.com") {
      url.protocol = "https:";
      url.hostname = "grok.com";
      url.hash = "";
      return url.toString();
    }
    if (host === "muse.ai") {
      url.protocol = "https:";
      url.hostname = "muse.ai";
      url.hash = "";
      return url.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function videoChatKind(rawOrUrl) {
  const url = grokChatUrl(rawOrUrl) || String(rawOrUrl || "").trim();
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
      .hostname.replace(/^www\./, "").toLowerCase();
    if (host === "muse.ai") return "muse";
    if (host === "grok.com") return "grok";
    if (host === "x.com" || host === "twitter.com") return "x";
  } catch { /* ignore */ }
  return "grok";
}

export function videoChatLabel(rawOrUrl) {
  return videoChatKind(rawOrUrl) === "muse" ? "Muse" : "Grok";
}

export function videoChatMatchPatterns(rawOrUrl) {
  const kind = videoChatKind(rawOrUrl);
  if (kind === "muse") return ["https://muse.ai/*", "https://www.muse.ai/*"];
  if (kind === "x") return ["https://x.com/i/grok*", "https://twitter.com/i/grok*"];
  return ["https://grok.com/*", "https://www.grok.com/*"];
}

/** Fresh chat URL: leave prior product conversation so attachments do not stick. */
export function grokFreshChatUrl(raw) {
  const target = grokChatUrl(raw);
  if (!target) return "https://grok.com/";
  const url = new URL(target);
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "muse.ai") {
    // Prior thread → blank new thread so old product images are gone.
    if (/^\/thread\//i.test(url.pathname) && !/\/thread\/new\/?$/i.test(url.pathname)) {
      return "https://muse.ai/thread/new";
    }
    if (!url.pathname || url.pathname === "/") return "https://muse.ai/thread/new";
    return target;
  }
  if (/^\/(?:c|chat|conversation)\//i.test(url.pathname)) return "https://grok.com/";
  // Keep custom bots on /bot/{id}; strip prior conversation so attachments do not stick.
  if (/^\/bot\//i.test(url.pathname)) {
    url.searchParams.delete("chat");
    url.searchParams.delete("conversation");
    return url.toString();
  }
  if (/^\/project\//i.test(url.pathname)) {
    url.searchParams.delete("chat");
    url.searchParams.delete("conversation");
    return url.toString();
  }
  return target;
}

export function buildGrokChatText({ masterPrompt }) {
  return String(masterPrompt || "").trim();
}

// ---------------------------------------------------------------------------
// v3.1.2 — Custom Grok / Grok Project link helpers (shared by panel + background)
// ---------------------------------------------------------------------------

/** Default target when no custom link is saved (same as before v3.1.2). */
export const DEFAULT_GROK_URL = "https://grok.com/";

/** Storage key kept from 2.7.x / 3.x. Legacy aliases are only read, never written. */
export const GROK_TARGET_KEY = "grokTargetUrl";
export const GROK_TARGET_LEGACY_KEYS = ["grokProjectUrl", "grokUrl", "grokTarget"];

export const GROK_URL_ERROR =
  "Link Grok không hợp lệ. Dán link grok.com (ví dụ https://grok.com/project/…), x.com/i/grok hoặc muse.ai.";

function parseUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const withProtocol = /^https?:\/\//i.test(text) ? text : "https://" + text;
  try {
    const url = new URL(withProtocol);
    if (!/^https?:$/.test(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

function hostOf(url) {
  return url.hostname.replace(/^www\./, "").toLowerCase();
}

/**
 * Normalize a user-entered Grok link.
 * Empty → default. Accepts grok.com (/, /imagine, /project/…, /c/…, /bot/…),
 * x.com/i/grok… and muse.ai. Returns "" for anything else.
 */
export function normalizeGrokUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return DEFAULT_GROK_URL;
  const url = parseUrl(text);
  if (!url) return "";
  const host = hostOf(url);
  url.protocol = "https:";
  url.hash = "";
  if (host === "grok.com") {
    url.hostname = "grok.com";
    // A project link copied from an old conversation carries ?chat=…; keep the project itself.
    if (/^\/project\//i.test(url.pathname)) {
      url.searchParams.delete("chat");
      url.searchParams.delete("conversation");
    }
    return url.toString();
  }
  if (host === "muse.ai") {
    url.hostname = "muse.ai";
    return url.toString();
  }
  if ((host === "x.com" || host === "twitter.com") && /^\/i\/grok(?:\/|$)/i.test(url.pathname)) {
    url.hostname = "x.com";
    return url.toString();
  }
  return "";
}

export function isValidGrokUrl(raw) {
  return !!normalizeGrokUrl(raw);
}

/** Validate for saving: { ok, url, error }. Empty is ok and means default. */
export function validateGrokUrlInput(raw) {
  const text = String(raw || "").trim();
  if (!text) return { ok: true, url: "", error: "" };
  const url = normalizeGrokUrl(text);
  if (!url) return { ok: false, url: "", error: GROK_URL_ERROR };
  return { ok: true, url: isDefaultGrokTarget(url) ? "" : url, error: "" };
}

/** Read saved target from a storage object, honouring legacy key names. */
export function readStoredGrokTarget(stored) {
  const src = stored || {};
  for (const key of [GROK_TARGET_KEY, ...GROK_TARGET_LEGACY_KEYS]) {
    const value = src[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Effective target URL: saved custom link or the default. Invalid saved values fall back to default. */
export function getGrokTargetUrl(settings) {
  const saved = typeof settings === "string" ? settings : readStoredGrokTarget(settings);
  return normalizeGrokUrl(saved) || DEFAULT_GROK_URL;
}

function grokScope(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url) return null;
  const host = hostOf(url);
  const path = url.pathname || "/";
  if (host === "grok.com") {
    const project = path.match(/^\/project\/([^/?#]+)/i);
    if (project) return { kind: "grok", type: "project", id: project[1] };
    const bot = path.match(/^\/bot\/([^/?#]+)/i);
    if (bot) return { kind: "grok", type: "bot", id: bot[1] };
    if (path === "/" || /^\/imagine\/?$/i.test(path)) return { kind: "grok", type: "default", id: "" };
    return { kind: "grok", type: "path", id: path.replace(/\/$/, "") };
  }
  if (host === "muse.ai") {
    if (path === "/" || /^\/thread\/new\/?$/i.test(path)) return { kind: "muse", type: "default", id: "" };
    return { kind: "muse", type: "path", id: path.replace(/\/$/, "") };
  }
  if (host === "x.com" || host === "twitter.com") return { kind: "x", type: "path", id: path.replace(/\/$/, "") };
  return null;
}

/** True when the target is empty / grok.com home / grok.com/imagine (normal reuse behaviour). */
export function isDefaultGrokTarget(raw) {
  const target = normalizeGrokUrl(raw);
  if (!target) return false;
  const scope = grokScope(target);
  return !!scope && scope.type === "default";
}

/** True when a custom destination (Grok Project, bot, specific chat, Muse thread…) is configured. */
export function isCustomGrokTarget(raw) {
  const saved = String(raw || "").trim();
  if (!saved) return false;
  const target = normalizeGrokUrl(saved);
  if (!target) return false;
  const scope = grokScope(target);
  return !!scope && scope.type !== "default";
}

/** Short label for UI badges. */
export function grokTargetLabel(raw) {
  const saved = String(raw || "").trim();
  if (!isCustomGrokTarget(saved)) return "Mặc định: grok.com";
  const scope = grokScope(normalizeGrokUrl(saved));
  if (scope?.type === "project") return "Project Grok";
  if (scope?.type === "bot") return "Bot Grok";
  if (scope?.kind === "muse") return "Muse";
  return "Link Grok riêng";
}

/**
 * Does an open tab belong to the configured target?
 * Project target → only tabs on /project/<same id> (optionally with ?chat=…).
 * Default target → any grok.com tab (previous behaviour).
 */
export function doesTabMatchGrokTarget(tabUrl, targetUrl) {
  const tab = grokScope(tabUrl);
  if (!tab) return false;
  const target = grokScope(getGrokTargetUrl(targetUrl));
  if (!target || tab.kind !== target.kind) return false;
  if (target.type === "default") return true;
  if (target.type === "project" || target.type === "bot") {
    return tab.type === target.type && tab.id === target.id;
  }
  return tab.type !== "default" && tab.id === target.id;
}

/**
 * Pick the tab to use for sending.
 * Custom target: exact/same-scope tab only (never an unrelated /imagine or other project), else null → open new.
 * Default target: previous behaviour (prefer a non-active grok tab, else any).
 */
export function pickGrokTabForTarget(tabs, targetUrl) {
  const list = (tabs || []).filter((tab) => tab?.id);
  if (isCustomGrokTarget(targetUrl)) {
    const matches = list.filter((tab) => doesTabMatchGrokTarget(tab.url || tab.pendingUrl || "", targetUrl));
    return matches.find((tab) => !tab.active) || matches[0] || null;
  }
  return list.find((tab) => !tab.active) || list[0] || null;
}
