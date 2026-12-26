/**
 * Tab management helpers for TikTok, ChatGPT, and Grok / Muse.
 */

import { grokFreshChatUrl, videoChatKind, isCustomGrokTarget, pickGrokTabForTarget } from "../core/grok-chat.js";
import { chatgptProjectUrl } from "../core/gpt-web.js";

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function normalizeTikTokUrl(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = match ? match[0] : trimmed;
  try {
    const u = new URL(candidate.startsWith("http") ? candidate : "https://" + candidate);
    if (!/(^|\.)tiktok\.com$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export async function waitTabComplete(tabId, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new Error("tab_closed");
    if (tab.status === "complete") return tab;
    await sleep(300);
  }
  return chrome.tabs.get(tabId);
}

export const TIKTOK_SHOP_HOME = "https://www.tiktok.com/shop";

export async function openTikTokShopHome() {
  const existing = await chrome.tabs.query({
    url: ["https://www.tiktok.com/shop*", "https://shop.tiktok.com/*"],
  });
  const hit = existing.find((tab) => tab?.id);
  if (hit?.id) {
    await showTab(hit.id);
    return { ok: true, tabId: hit.id, reused: true, url: hit.url || TIKTOK_SHOP_HOME };
  }
  const tabId = await openOrReuseTikTokTab(TIKTOK_SHOP_HOME);
  await waitTabComplete(tabId);
  await showTab(tabId);
  return { ok: true, tabId, reused: false, url: TIKTOK_SHOP_HOME };
}

export async function openOrReuseTikTokTab(url) {
  const key = "studioTabId";
  const stored = await chrome.storage.session.get(key);
  if (stored[key]) {
    const tab = await chrome.tabs.get(stored[key]).catch(() => null);
    if (tab?.id && !tab.active && normalizeTikTokUrl(tab.url)) {
      await chrome.tabs.update(tab.id, { url, active: false });
      return tab.id;
    }
  }
  const created = await chrome.tabs.create({ url, active: false });
  await chrome.storage.session.set({ [key]: created.id });
  return created.id;
}

export async function showTab(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.id) return;
  await chrome.tabs.update(tab.id, { active: true });
  if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}

export async function openExactGrok(target) {
  const tabs = await chrome.tabs.query({ url: ["https://grok.com/*", "https://www.grok.com/*"] });
  const wanted = target.replace(/\/$/, "");
  const same = tabs.find((tab) => String(tab.url || "").split("#")[0].replace(/\/$/, "") === wanted);
  if (same?.id) {
    await chrome.tabs.update(same.id, { active: false });
    return same.id;
  }
  const created = await chrome.tabs.create({ url: target, active: false });
  return created.id;
}

export async function openQuietTab(matchPatterns, url) {
  const tabs = await chrome.tabs.query({ url: matchPatterns });
  const quiet = tabs.find((item) => item.id && !item.active);
  if (quiet?.id) {
    await chrome.tabs.update(quiet.id, { active: false });
    return quiet.id;
  }
  const created = await chrome.tabs.create({ url, active: false });
  return created.id;
}

/**
 * One video-chat tab only (Grok or Muse — saves RAM). Reuse existing host tab;
 * leave prior conversation -> blank chat so previous product images don't linger.
 */
export async function openCleanGrokTab(savedTarget, tabs) {
  const kind = videoChatKind(savedTarget);
  const fresh = grokFreshChatUrl(savedTarget)
    || (kind === "muse" ? "https://muse.ai/thread/new" : "https://grok.com/");
  const custom = isCustomGrokTarget(savedTarget);
  const existing = custom
    ? pickGrokTabForTarget(tabs, savedTarget)
    : (tabs.find((tab) => tab?.id && !tab.active) || tabs.find((tab) => tab?.id));
  if (existing?.id) {
    // Wipe the old thread (7 leftover product thumbs) before filling.
    await chrome.tabs.update(existing.id, { url: "about:blank", active: true }).catch(() => {});
    await sleep(200);
    await chrome.tabs.update(existing.id, { url: fresh, active: true });
    await waitTabComplete(existing.id);
    await sleep(1200);
    return existing.id;
  }
  const created = await chrome.tabs.create({ url: fresh, active: true });
  await waitTabComplete(created.id);
  await sleep(1200);
  return created.id;
}

export async function focusOrOpenUrl(matchPatterns, url) {
  const tabs = await chrome.tabs.query({ url: matchPatterns });
  const wanted = String(url || "").split("#")[0].replace(/\/$/, "");
  const exact = tabs.find((item) => String(item.url || "").split("#")[0].replace(/\/$/, "") === wanted);
  if (exact?.id) {
    await chrome.tabs.update(exact.id, { active: true });
    return exact.id;
  }
  const tab = tabs.find((item) => item.active) || tabs[0];
  if (tab?.id) {
    const bareHost = /^https:\/\/(chatgpt\.com|chat\.openai\.com|grok\.com|muse\.ai)\/?$/i.test(wanted);
    if (wanted && !bareHost) await chrome.tabs.update(tab.id, { url, active: true });
    else await chrome.tabs.update(tab.id, { active: true });
    return tab.id;
  }
  const created = await chrome.tabs.create({ url, active: true });
  return created.id;
}

export async function openChatGptTarget(raw) {
  const target = chatgptProjectUrl(raw) || "https://chatgpt.com/";
  return focusOrOpenUrl(
    ["https://chatgpt.com/*", "https://www.chatgpt.com/*", "https://chat.openai.com/*"],
    target,
  );
}
