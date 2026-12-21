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
  } catch { /* ignore */ }
  return "grok";
}

export function videoChatLabel(rawOrUrl) {
  return videoChatKind(rawOrUrl) === "muse" ? "Muse" : "Grok";
}

export function videoChatMatchPatterns(rawOrUrl) {
  return videoChatKind(rawOrUrl) === "muse"
    ? ["https://muse.ai/*", "https://www.muse.ai/*"]
    : ["https://grok.com/*", "https://www.grok.com/*"];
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
