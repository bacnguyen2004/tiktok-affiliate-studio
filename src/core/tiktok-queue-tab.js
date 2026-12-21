import { normalizeTikTokUrl, productIdFromUrl } from "./telegram.js";

const KEY = "tiktokQueueTab";

// Only a successful scrape grants permission to navigate or close this tab.
// Keep that permission across MV3 worker restarts, never across browser sessions.
export function createTikTokQueueTab({ tabs, storage: { session } }) {
  let current = null;
  const restored = session.get(KEY).then((data) => {
    const saved = data[KEY];
    if (Number.isInteger(saved?.id) && normalizeTikTokUrl(saved.pageUrl)) current = saved;
  }).catch(() => {});

  async function forget(id) {
    await restored;
    if (current?.id !== id) return;
    current = null;
    await session.remove(KEY).catch(() => {});
  }

  // Give the tab to the user even if they switch away before the queue ends.
  tabs.onActivated.addListener(({ tabId }) => void forget(tabId));
  tabs.onRemoved.addListener((tabId) => void forget(tabId));

  async function takeReady() {
    await restored;
    const saved = current;
    if (!saved?.pageUrl) return null;
    await session.remove(KEY);
    const tab = await tabs.get(saved.id).catch(() => null);
    if (current !== saved) return null;
    current = null;
    if (!tab || tab.active || tab.pinned || tab.pendingUrl || tab.url !== saved.pageUrl) return null;
    return tab.id;
  }

  async function open(url) {
    const id = await takeReady();
    if (id != null) {
      current = { id };
      try {
        await tabs.update(id, { url, active: false });
        return id;
      } catch (error) {
        if (await tabs.get(id).catch(() => null)) throw error;
        // The user closed the tab between get() and update().
      }
    }
    const tab = await tabs.create({ url, active: false });
    current = tab.active || tab.pinned ? null : { id: tab.id };
    return tab.id;
  }

  async function markReady(id, pageUrl) {
    await restored;
    if (current?.id !== id || !normalizeTikTokUrl(pageUrl)) return;
    current = { id, pageUrl };
    await session.set({ [KEY]: current });
  }

  async function closeIdle() {
    const id = await takeReady();
    if (id != null) await tabs.remove(id);
  }

  // A parked tab belongs to one queue item. Never give it to the next scrape.
  const captchaKey = (queueId) => `tiktokCaptcha:${queueId}`;

  async function parkCaptcha(queueId, id, link, pageUrl) {
    await forget(id);
    await session.set({ [captchaKey(queueId)]: { id, link, pageUrl } });
  }

  async function captchaTab(queueId, link) {
    const key = captchaKey(queueId);
    const saved = (await session.get(key))[key];
    if (!saved || saved.link !== link) return null;
    const tab = await tabs.get(saved.id).catch(() => null);
    if (!tab || !normalizeTikTokUrl(tab.url) || (tab.pendingUrl && tab.pendingUrl !== tab.url)) return null;
    const expected = productIdFromUrl(link) || productIdFromUrl(saved.pageUrl);
    const matches = tab.url === saved.pageUrl || tab.url === link ||
      (expected && productIdFromUrl(tab.url) === expected);
    return matches ? tab : null;
  }

  function clearCaptcha(queueId) {
    return session.remove(captchaKey(queueId));
  }

  return { open, markReady, closeIdle, parkCaptcha, captchaTab, clearCaptcha };
}
