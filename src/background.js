/**
 * TikTok Affiliate Studio — background service worker
 * Product fetch, project store, and sending a saved prompt to Grok.
 */

import { upsertFromFetch, setSelectedImages, getProject, listProjects, deleteProject, setProjectStatus, ProjectStatus } from "./core/project-manager.js";
import { chatgptProjectUrl, uniqueImageUrls } from "./core/gpt-web.js";
import { narrationRisk, readTimelineSpeech } from "./core/sales-voice.js";
import { suggestSelectedImages, resolveProductImageUrls } from "./core/image-filter.js";
import { ensureOnCameraCharacter } from "./core/content-engine.js";

import { buildGrokChatText, grokAttachCharacter, grokChatUrl, grokFreshChatUrl, videoChatKind, videoChatLabel, videoChatMatchPatterns } from "./core/grok-chat.js";
import { BEST_IMAGE_MODEL, PRODUCT_ANGLE_VIEWS, editProductAngles, editProductStill, fetchImageBlobs, IMAGE_MODEL_FALLBACKS } from "./core/gpt-image.js";
import { fillGrokComposer } from "./content/grok-fill.js";
import { grokWaitFailure, waitForGrokVideoReady, waitIfGrokBusy } from "./core/grok-wait.js";
import { listProjectIds, getCharacter, listCharacters, putCharacter, deleteCharacter, getDefaultCharacter } from "./storage/indexed-db.js";
import { normalizeTikTokUrl, productIdFromUrl, buildPhoneMessage } from "./core/telegram.js";
import { createTelegramBridge } from "./core/telegram-bridge.js";
import { createTikTokQueueTab } from "./core/tiktok-queue-tab.js";

const DOWNLOAD_ROOT = "TikTok Products";
const DEFAULT_WAIT_MS = 20000;
const VERSION = chrome.runtime.getManifest().version;

/** @type {{ tabId: number, link: string, pageUrl: string } | null} */
let pending = null;

const BUNDLED_PROMPTS = ["1729872875829692626", "1730110022202853864"];

async function readBundledPrompt(productId) {
  try {
    const url = chrome.runtime.getURL(`templates/saved-prompts/${productId}.md`);
    const res = await fetch(url);
    if (!res.ok) return "";
    return (await res.text()).trim();
  } catch {
    return "";
  }
}

/** Put a pasted master prompt on an existing product project, once. */
async function applyBundledPrompt(project) {
  if (!BUNDLED_PROMPTS.includes(project?.productId) || project.prompts || project.fetchId) return project;
  const text = await readBundledPrompt(project.productId);
  if (!text) return project;
  const stored = await chrome.storage.local.get("bundledPromptsApplied");
  const applied = stored.bundledPromptsApplied || {};
  if (applied[project.productId]) return project;
  const prompts = {
    ...(project.prompts || {}),
    localDraft: {
      variant: 1,
      duration: 30,
      aspect: "9:16",
      masterPrompt: text,
      caption: project.prompts?.localDraft?.caption || project.prompts?.videos?.[0]?.caption || "",
      source: "saved_prompt",
    },
  };
  const status =
    project.status === ProjectStatus.GROK_PREPARED
      ? ProjectStatus.GROK_PREPARED
      : ProjectStatus.PROMPT_READY;
  const saved = await setProjectStatus(project.productId, status, { prompts });
  applied[project.productId] = true;
  await chrome.storage.local.set({ bundledPromptsApplied: applied });
  log(`[prompt] đã gắn master prompt vào ${project.productId}`);
  return saved;
}

async function applyKnownBundledPrompts() {
  for (const id of BUNDLED_PROMPTS) {
    const project = await getProject(id);
    if (!project) continue;
    await applyBundledPrompt(project);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  log(`installed ${VERSION}`);
  applyKnownBundledPrompts().catch((e) => log(e.message));
  telegram.warm().catch((e) => log(`[telegram] ${e.message}`));
});

chrome.runtime.onStartup.addListener(() => {
  telegram.warm().catch((e) => log(`[telegram] ${e.message}`));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  telegram.onAlarm(alarm.name).catch((e) => log(`[telegram] ${e.message}`));
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "telegram-listen") return;
  telegram.ensureListenLoop();
});

applyKnownBundledPrompts().catch((e) => log(e.message));

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch {
    /* setPanelBehavior covers most cases */
  }
});

const pendingReady = chrome.storage.local.get("pendingCaptcha").then(({ pendingCaptcha }) => {
  pending = pendingCaptcha || null;
});

let logWrite = Promise.resolve();
function updateLog(edit) {
  logWrite = logWrite.then(async () => {
    const { actionLog } = await chrome.storage.local.get("actionLog");
    await chrome.storage.local.set({ actionLog: edit(Array.isArray(actionLog) ? actionLog : []) });
  }).catch((error) => console.warn("Không lưu được nhật ký", error.message));
  return logWrite;
}

function log(line) {
  const entry = { at: new Date().toISOString(), line: String(line).slice(0, 500) };
  updateLog((rows) => [...rows.slice(-499), entry]);
  console.log("[tt-studio]", line);
}

async function setPending(value) {
  pending = value;
  if (value) await chrome.storage.local.set({ pendingCaptcha: value });
  else await chrome.storage.local.remove("pendingCaptcha");
}

function normalizeInputLink(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return normalizeTikTokUrl(/^[\w.-]+\.tiktok\.com\//i.test(s) ? `https://${s}` : s);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitTabComplete(tabId, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new Error("tab_closed");
    if (tab.status === "complete") return tab;
    await sleep(300);
  }
  return chrome.tabs.get(tabId);
}

async function openOrReuseTikTokTab(url) {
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

const queueTab = createTikTokQueueTab(chrome);

async function showTab(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.id) return;
  await chrome.tabs.update(tab.id, { active: true });
  if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}

async function showQueueCaptcha(id) {
  const { queue } = await telegram.state();
  const item = queue.find((row) => row.id === id && row.status === "captcha");
  if (!item || !normalizeTikTokUrl(item.url)) return { ok: false, error: "Mục này không còn chờ captcha." };
  const tab = await queueTab.captchaTab(id, item.url);
  if (tab) {
    await showTab(tab.id);
  } else {
    const opened = await chrome.tabs.create({ url: item.url, active: true });
    await queueTab.parkCaptcha(id, opened.id, item.url, item.url);
  }
  return { ok: true };
}

async function injectAndScrape(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["src/content/scrape.js"],
    world: "ISOLATED",
  });
  const first = results?.[0]?.result;
  if (first && typeof first === "object") return first;
  return { ok: false, error: "inject_failed", security: false, status: "FAILED" };
}

/**
 * Hydration retries: initial wait + up to 3 scrapes with backoff.
 * Stop early when gallery looks healthy.
 */
async function scrapeWithSettle(tabId, waitMs) {
  await sleep(Math.min(Math.max(waitMs, 3000), 45000));

  let best = await injectAndScrape(tabId);
  if (best?.security) return best;

  const backoffs = [4000, 8000, 12000];
  for (let i = 0; i < backoffs.length; i++) {
    if (isHealthyScrape(best)) return best;
    if (best?.security) return best;
    log(`scrape retry ${i + 1}/${backoffs.length} gallery=${best?.product?.galleryCount || 0}`);
    await sleep(backoffs[i]);
    const again = await injectAndScrape(tabId);
    best = pickBetterReply(best, again);
    if (again?.security) return again;
  }
  return best;
}

function isHealthyScrape(reply) {
  if (!reply?.ok || reply.security || reply.partial || reply.status === "PARTIAL") return false;
  const n = reply?.product?.galleryCount || 0;
  const expect = reply?.product?.expectedCoverCount || 0;
  const coverN = (reply?.product?.coverImages || []).length;
  if (n >= Math.max(expect || 0, 4) && n >= 1) return true;
  if (coverN >= 4 && n >= coverN) return true;
  return false;
}

function pickBetterReply(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.security) return b;
  if ((a.status === "OK") !== (b.status === "OK")) return b.status === "OK" ? b : a;
  const an = a?.product?.galleryCount || 0;
  const bn = b?.product?.galleryCount || 0;
  if (bn > an) return b;
  if (b.ok && !a.ok && bn >= an) return b;
  if ((b?.product?.title || "").length > (a?.product?.title || "").length && bn >= an) return b;
  return a;
}

function extFromUrl(url) {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.includes(".png")) return "png";
    if (path.includes(".jpeg") || path.includes(".jpg")) return "jpg";
    if (path.includes(".heic")) return "heic";
    if (path.includes(".webp")) return "webp";
  } catch {
    /* ignore */
  }
  return "jpg";
}

function sanitizeFolder(name) {
  return (
    String(name || "unknown")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "unknown"
  );
}

async function downloadUrl(url, filename) {
  const safeName = String(filename).replace(/\\/g, "/");
  const id = await chrome.downloads.download({
    url, filename: safeName, conflictAction: "overwrite", saveAs: false,
  });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === "complete") return id;
    if (!item || item.state === "interrupted") throw new Error(item?.error || "Tải tệp bị gián đoạn.");
    await sleep(300);
  }
  throw new Error("Chưa xác nhận tải xong sau 60 giây.");
}

async function downloadText(filename, text, mime = "application/json") {
  const dataUrl = "data:" + mime + ";charset=utf-8," + encodeURIComponent(text);
  await downloadUrl(dataUrl, filename);
}

function buildDescriptionMd(product) {
  const lines = [
    `# ${product.title || "Product"}`,
    "",
    `- **Product ID:** ${product.productId || ""}`,
    `- **Price:** ${product.priceDisplay || product.price || ""}`,
    `- **Sold:** ${product.sold || ""}`,
    `- **Rating:** ${product.rating || ""}`,
    `- **Brand:** ${product.brand || ""}`,
    `- **Seller:** ${product.seller || ""}`,
    `- **Images:** ${product.galleryCount || 0} (cover ${(product.coverImages || []).length}, selected ${(product.selectedImages || []).length})`,
    `- **URL:** ${product.pageUrl || ""}`,
    `- **Scraped:** ${product.scrapedAt || ""}`,
    "",
    "## Mô tả",
    "",
    product.description || "(không có mô tả)",
    "",
  ];
  if (product.specs) {
    lines.push("## Specs", "", product.specs, "");
  }
  if (product.hashtags?.length) {
    lines.push("## Hashtags", "", product.hashtags.join(" "), "");
  }
  if (product.skus?.length) {
    lines.push("## SKU", "");
    for (const s of product.skus) {
      const label = [s.name, s.id].filter(Boolean).join(" · ") || "sku";
      const price = typeof s.price === "string" ? s.price : "";
      lines.push(price ? `- ${label} — ${price}` : `- ${label}`);
    }
    lines.push("");
  }
  if (product.selectedImages?.length) {
    lines.push("## Ảnh đã chọn (URL)", "");
    product.selectedImages.forEach((u, i) => lines.push(`${i + 1}. ${u}`));
    lines.push("");
  }
  if (product.gallery?.length) {
    lines.push("## Tất cả ảnh (URL)", "");
    product.gallery.forEach((u, i) => lines.push(`${i + 1}. ${u}`));
    lines.push("");
  }
  return lines.join("\n");
}

/** Explicit click only. Writes the chosen refs plus product.json / description.md. */
async function saveSelectedPack(product, urls) {
  const selected = (Array.isArray(urls) ? urls : product.selectedImages || []).filter(Boolean);
  if (!selected.length) return { ok: false, error: "Chọn ít nhất 1 ảnh trước khi tải." };

  const id = sanitizeFolder(product.productId || "unknown");
  const folder = `${DOWNLOAD_ROOT}/${id}`;
  const productOut = { ...product, selectedImages: selected };
  const files = [];

  await downloadText(`${folder}/product.json`, JSON.stringify(productOut, null, 2), "application/json");
  files.push("product.json");
  await downloadText(`${folder}/description.md`, buildDescriptionMd(productOut), "text/markdown");
  files.push("description.md");

  let imageCount = 0;
  const failed = [];
  for (let i = 0; i < selected.length; i++) {
    const n = String(i + 1).padStart(2, "0");
    const ext = extFromUrl(selected[i]);
    try {
      await downloadUrl(selected[i], `${folder}/images/selected/ref_${n}.${ext}`);
      files.push(`images/selected/ref_${n}.${ext}`);
      imageCount += 1;
    } catch (e) {
      failed.push(n);
      log(`selected download fail ${n}: ${e.message}`);
    }
  }

  if (!imageCount) return { ok: false, error: "Không tải được ảnh đã chọn.", folder, files, failed };
  return {
    ok: true,
    folder,
    files,
    imageCount,
    selectedCount: selected.length,
    failed,
  };
}

function classifyFetchStatus(reply) {
  if (reply?.security) return "CAPTCHA_REQUIRED";
  if (reply?.status === "PARTIAL" || reply?.partial) return "PARTIAL";
  if (reply?.ok && (reply?.product?.galleryCount || 0) >= 1) return "OK";
  if (reply?.product?.title || reply?.product?.productId) return "PARTIAL";
  return "FAILED";
}

async function runFetch(link, { continuePending = false, waitMs = DEFAULT_WAIT_MS, queueId = "", resumeCaptcha = false } = {}) {
  await pendingReady;
  const input = normalizeInputLink(link);
  const webAuto = (await chrome.storage.local.get("webAuto")).webAuto === true;
  if (!input) {
    return { ok: false, status: "FAILED", error: "Nhập link TikTok hoặc mã sản phẩm hợp lệ." };
  }

  // Telegram captchas are tracked per row. Leave any manual retry untouched.
  const savePending = (value) => {
    if (queueId && pending && !pending.queueId) return;
    return setPending(value);
  };
  const previous = continuePending && normalizeInputLink(pending?.link) === input ? pending : null;
  const oldTab = previous?.tabId ? await chrome.tabs.get(previous.tabId).catch(() => null) : null;
  const previousId = productIdFromUrl(input) || productIdFromUrl(previous?.pageUrl);
  const reusable = oldTab && normalizeTikTokUrl(oldTab.url) &&
    (oldTab.url === previous.pageUrl || (previousId && previousId === productIdFromUrl(oldTab.url)));
  const openTab = queueId ? queueTab.open : openOrReuseTikTokTab;
  const parked = resumeCaptcha && queueId ? await queueTab.captchaTab(queueId, input) : null;
  if (resumeCaptcha && queueId) await queueTab.clearCaptcha(queueId);
  const tabId = parked?.id ?? (reusable ? oldTab.id : await openTab(input));
  const tab = await waitTabComplete(tabId);
  let pageUrl = tab.url || input;
  if (!normalizeTikTokUrl(pageUrl)) return { ok: false, status: "FAILED", error: "Tab đã rời TikTok." };
  log(`fetch ${productIdFromUrl(input) || "TikTok"} tab=${tabId}`);
  const reply = await scrapeWithSettle(tabId, waitMs);
  pageUrl = reply?.pageUrl || pageUrl;
  const fetchStatus = classifyFetchStatus(reply);

  if (fetchStatus === "CAPTCHA_REQUIRED") {
    if (queueId) {
      await queueTab.parkCaptcha(queueId, tabId, input, pageUrl);
      if (pending?.queueId === queueId) await setPending(null);
    } else {
      await showTab(tabId);
      await setPending({ tabId, link: input, pageUrl, queueId, captcha: true });
    }
    log("captcha / security check — waiting for manual solve");
    return {
      ok: false,
      status: "CAPTCHA_REQUIRED",
      needCaptcha: true,
      keepTab: true,
      tabId,
      pageUrl,
      message: queueId
        ? "Đã bỏ qua link gặp captcha. Bấm Mở captcha, giải tay rồi bấm Tiếp tục tại mục này."
        : "Trang Security Check / captcha. Giải tay trên tab TikTok rồi bấm «Tiếp tục lấy sản phẩm».",
    };
  }

  if (fetchStatus === "FAILED") {
    await savePending({ tabId, link: input, pageUrl, queueId });
    return {
      ok: false,
      status: "FAILED",
      needCaptcha: false,
      keepTab: true,
      tabId,
      pageUrl,
      error: reply?.error || "scrape_failed",
      message: "Chưa lấy được dữ liệu SP. Đợi trang load / đăng nhập TikTok rồi bấm Tiếp tục.",
      product: reply?.product || null,
    };
  }

  const product = reply.product;
  const expectedId = productIdFromUrl(input);
  const pageId = productIdFromUrl(pageUrl);
  if (!normalizeTikTokUrl(pageUrl)) return { ok: false, status: "FAILED", error: "Trang sản phẩm không còn trên TikTok." };
  const id = String(product.productId || pageId || expectedId || "");
  if (!/^\d{10,22}$/.test(id) || (expectedId && id !== expectedId) || (pageId && id !== pageId)) {
    return { ok: false, status: "FAILED", error: "Không xác nhận được mã sản phẩm. Kiểm tra link TikTok và thử lại." };
  }
  product.productId = id;
  if (!product.selectedImages?.length) {
    product.selectedImages = suggestSelectedImages(product);
  }

  const project = await upsertFromFetch(product, null, fetchStatus);
  const preserved = fetchStatus === "PARTIAL" && !product.galleryCount && project.product?.galleryCount > 0;
  const pack = project.packFolder
    ? { folder: project.packFolder, files: [], imageCount: 0, selectedCount: project.selectedImages.length, alreadyOnDisk: true }
    : null;
  await savePending(fetchStatus === "PARTIAL" ? { tabId, link: input, pageUrl, queueId } : null);

  await chrome.storage.local.set({
    lastProduct: project.product,
    lastPack: pack,
    lastProjectId: project.productId,
  });

  if (queueId && fetchStatus === "OK") {
    await queueTab.markReady(tabId, pageUrl).catch(() => log("Không lưu được trạng thái tab TikTok."));
  }
  const tag = fetchStatus === "OK" ? "ok" : fetchStatus.toLowerCase();
  log(
    `[product] ${tag} ${product.productId} gallery=${product.galleryCount || 0} selected=${project.selectedImages?.length || 0} (chưa tải file)`
  );

  return {
    ok: fetchStatus === "OK",
    webAuto,
    partial: fetchStatus === "PARTIAL",
    status: fetchStatus,
    needCaptcha: false,
    product: project.product,
    project,
    pack,
    pageUrl,
    message: preserved
      ? "Lần này không lấy được ảnh. Đang hiển thị bản đã lưu trước đó, hãy kiểm tra lại giá và bấm Tiếp tục."
      : fetchStatus === "PARTIAL"
        ? `PARTIAL — có dữ liệu SP nhưng ảnh chưa đủ (${project.product?.galleryCount || 0}). F5 tab TikTok rồi bấm Tiếp tục.`
        : undefined,
  };
}

/** Exact URL match only; otherwise open a new background tab. */
async function openExactGrok(target, _automatic = false) {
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

/** Prefer an inactive matching tab; if only the active one exists, create new. */
async function openQuietTab(matchPatterns, url) {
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
 * One video-chat tab only (Grok or Muse — tiết kiệm RAM). Reuse existing host tab;
 * leave prior conversation → blank chat so ảnh SP cũ không còn trong ô đính kèm.
 */
async function openCleanGrokTab(savedTarget, tabs) {
  const kind = videoChatKind(savedTarget);
  const fresh = grokFreshChatUrl(savedTarget)
    || (kind === "muse" ? "https://muse.ai/thread/new" : "https://grok.com/");
  const existing = tabs.find((tab) => tab?.id && !tab.active) || tabs.find((tab) => tab?.id);
  if (existing?.id) {
    const cur = String(existing.url || "");
    let onConvo = false;
    try {
      const path = new URL(cur).pathname || "";
      onConvo = kind === "muse"
        ? (/^\/thread\//i.test(path) && !/\/thread\/new\/?$/i.test(path))
        // Prior home chats (/c/…) or any ?chat= (including /bot/…?chat=).
        : (/\/(?:c|chat|conversation)\//i.test(cur) || /[?&](?:chat|conversation)=/i.test(cur));
    } catch {
      onConvo = /\/(?:c|chat|conversation|thread)\//i.test(cur);
    }
    const same = cur.split("#")[0].replace(/\/$/, "") === fresh.replace(/\/$/, "");
    if (onConvo || !same) {
      await chrome.tabs.update(existing.id, { url: fresh, active: false });
      await waitTabComplete(existing.id);
      await sleep(1200);
    } else {
      await chrome.tabs.update(existing.id, { active: false });
    }
    return existing.id;
  }
  const created = await chrome.tabs.create({ url: fresh, active: false });
  await waitTabComplete(created.id);
  await sleep(1200);
  return created.id;
}

async function focusOrOpenUrl(matchPatterns, url) {
  const tabs = await chrome.tabs.query({ url: matchPatterns });
  const wanted = String(url || "").split("#")[0].replace(/\/$/, "");
  const exact = tabs.find((item) => String(item.url || "").split("#")[0].replace(/\/$/, "") === wanted);
  if (exact?.id) {
    await chrome.tabs.update(exact.id, { active: true });
    return exact.id;
  }
  const tab = tabs.find((item) => item.active) || tabs[0];
  if (tab?.id) {
    // Navigate existing ChatGPT/Grok-host tab to the saved project/bot URL when provided.
    const bareHost = /^https:\/\/(chatgpt\.com|chat\.openai\.com|grok\.com|muse\.ai)\/?$/i.test(wanted);
    if (wanted && !bareHost) await chrome.tabs.update(tab.id, { url, active: true });
    else await chrome.tabs.update(tab.id, { active: true });
    return tab.id;
  }
  const created = await chrome.tabs.create({ url, active: true });
  return created.id;
}

async function openChatGptTarget(raw) {
  const target = chatgptProjectUrl(raw) || "https://chatgpt.com/";
  return focusOrOpenUrl(
    ["https://chatgpt.com/*", "https://www.chatgpt.com/*", "https://chat.openai.com/*"],
    target
  );
}

let packFlight = false;

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function imageForModel(url, web = false) {
  if (!url) return "";
  if (String(url).startsWith("data:image")) return url;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  if (web && (blob.size < 32 || blob.size > 6000000 || !blob.type.startsWith("image/"))) {
    throw new Error("Ảnh sản phẩm không hợp lệ hoặc lớn hơn 6 MB.");
  }
  if (!web && blob.size > 900000) return url;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

/** Shrink for ChatGPT attach — keep under session storage limits. */
async function shrinkImageBlob(blob, maxEdge = 1280, quality = 0.82) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && blob.size <= 900000 && blob.type === "image/jpeg") {
      bitmap.close?.();
      return blob;
    }
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    return await canvas.convertToBlob({ type: "image/jpeg", quality });
  } catch {
    return blob;
  }
}

/**
 * Shrink product images for ChatGPT. Returns data URLs (Grok-style inject) + optional session key.
 */
async function packChatGptImages(urls = []) {
  const list = uniqueImageUrls(urls).slice(0, 6);
  const items = [];
  const dataUrls = [];
  const sourceUrls = [];
  for (let i = 0; i < list.length; i++) {
    const url = list[i];
    const res = await fetch(String(url).startsWith("data:") ? url : url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) continue;
    let blob = await res.blob();
    if (blob.size < 32 || !String(blob.type || "").startsWith("image/")) continue;
    blob = await shrinkImageBlob(blob, 1024, 0.78);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
    const ext = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg" }[type] || "jpg";
    const base64 = bytesToBase64(bytes);
    items.push({ name: `product-${i + 1}.${ext}`, type, base64 });
    dataUrls.push(`data:${type};base64,${base64}`);
    sourceUrls.push(url);
  }
  if (!items.length) throw new Error("Không chuẩn bị được ảnh sản phẩm cho ChatGPT.");
  const key = `gptWebImages:${Date.now()}:${crypto.randomUUID()}`;
  try { await chrome.storage.session.set({ [key]: items }); } catch { /* quota — dataUrls still work */ }
  return { key, count: items.length, dataUrls, sourceUrls };
}

async function channelHistory() {
  const projects = await listProjects();
  const rows = [];
  for (const project of projects) {
    for (const row of project.prompts?.history || []) rows.push(row);
  }
  return rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, 24);
}

function characterPhotos(character) {
  return (character?.referenceImages || [])
    .map((item) => (typeof item === "string" ? item : item?.dataUrl))
    .filter((url) => typeof url === "string" && url.startsWith("data:image"));
}

let preparingGrok = false;
async function prepareGrok(msg) {
  if (preparingGrok) return { ok: false, error: "Đang đưa một sản phẩm khác sang Grok." };
  preparingGrok = true;
  try {
    const result = await fillGrokForProject(msg);
    // The two automatic pipelines already wait for their own video below.
    // Manual sends return to the panel immediately while the worker monitors the file.
    if (!msg.automatic && result.fill?.sent && result.watchId) {
      void waitForGrokVideoReady({ tabId: result.tabId, watchId: result.watchId, log })
        .then(wait => log(`[grok] ${msg.productId} ${wait.ok ? wait.detail : wait.error}`))
        .catch(error => log(`[grok] ${error.message}`));
    }
    return result;
  } finally {
    preparingGrok = false;
  }
}

async function projectCharacter(project) {
  if (project.characterDisabled) return null;
  const picked = project.characterId ? await getCharacter(project.characterId) : null;
  return picked || getDefaultCharacter();
}

async function fillGrokForProject(msg) {
  const project = await getProject(msg.productId);
  if (!project) return { ok: false, error: "project_not_found" };
  if (msg.fetchId && msg.fetchId !== project.fetchId) return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại trong Lịch sử." };
  const pack = project.prompts?.pack || null;
  const draft = project.prompts?.localDraft || project.prompts?.videos?.[0] || null;
  const masterPrompt = msg.masterPrompt || draft?.masterPrompt || "";
  if (!String(masterPrompt).trim()) return { ok: false, error: "Chưa có prompt. Viết ở tab Prompt rồi bấm Lưu." };
  let promptText = typeof masterPrompt === "string" ? masterPrompt : String(masterPrompt);
  const risk = narrationRisk(readTimelineSpeech(promptText).join(" "), project.product);
  if (risk) return { ok: false, error: risk, blockedNarration: true };
  const character = await projectCharacter(project);

  const fromPanel = (project.characterDisabled ? [] : msg.characterDataUrls || [])
    .filter((url) => typeof url === "string" && url.startsWith("data:image"))
    .slice(0, 4);
  const storedCharacterUrls = characterPhotos(character).slice(0, 4);
  // HTTPS candidates only from this product's gallery — never trust stale selectedImages alone.
  const preferredHttps = [
    ...(msg.sourceImageUrls || []),
    ...((msg.imageUrls || []).filter((url) => typeof url === "string" && /^https?:\/\//.test(url))),
    ...(project.selectedImages || []),
  ];
  const sourceImageUrls = resolveProductImageUrls(project.product, preferredHttps, 6);
  if (!sourceImageUrls.length) {
    return { ok: false, error: "Chọn ảnh đúng sản phẩm này (trong gallery) trước khi đưa Grok." };
  }
  // Pack in the extension background (TikTok CDN works here). Page-context fetch on grok.com often fails / mixes drafts.
  let packed;
  try {
    packed = await packChatGptImages(sourceImageUrls);
  } catch (error) {
    return { ok: false, error: error.message || "Không tải được ảnh sản phẩm để gửi Grok." };
  }
  const imageUrls = packed.dataUrls;
  log(`[grok] packed ${packed.count} images for ${project.productId} (from ${sourceImageUrls.length} urls)`);
  // Save the selection and send status together after checking the project revision.
  const chatPack = pack
    ? { ...pack, format: msg.format || pack.format, usesPresenter: msg.usesPresenter ?? pack.usesPresenter }
    : { format: msg.format || "auto", usesPresenter: msg.usesPresenter, caption: msg.caption || "" };
  const webDraft = project.prompts?.localDraft?.source === "chatgpt_web";
  const faceless = ["hands", "pov", "product"].includes(chatPack.format);
  const characterDataUrls = faceless ? [] : fromPanel.length ? fromPanel : storedCharacterUrls;
  if (!webDraft && characterDataUrls.length) promptText = ensureOnCameraCharacter(promptText);
  const attachCharacter = characterDataUrls.length > 0 || grokAttachCharacter({
    format: characterDataUrls.length ? "hybrid" : chatPack.format,
    usesPresenter: chatPack.usesPresenter,
    masterPrompt: promptText,
  });
  const grokCharacterUrls = attachCharacter ? characterDataUrls : [];
  if (attachCharacter && !characterDataUrls.length) {
    try { await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
    return { ok: false, error: "Video có nhân vật nhưng chưa có ảnh nhân vật. Thêm ảnh ở Video → Nâng cao." };
  }
  const chatText = buildGrokChatText({
    masterPrompt: promptText,
    pack: chatPack,
    caption: msg.caption || draft.caption || pack?.caption || "",
    imageCount: imageUrls.length,
    characterCount: grokCharacterUrls.length,
  });
  // Một tab Grok/Muse: tái dùng, về chat trống nếu đang ở hội thoại cũ. Ảnh qua imageBagKey.
  let fill = { ok: false, filled: false, attached: 0, sent: false, error: "" };
  let grokTabId = 0;
  let watchId = "";
  let siteLabel = "Grok";
  try {
    const savedTarget = msg.automatic
      ? (msg.targetUrl || grokChatUrl((await chrome.storage.local.get("grokTargetUrl")).grokTargetUrl))
      : grokChatUrl((await chrome.storage.local.get("grokTargetUrl")).grokTargetUrl);
    siteLabel = videoChatLabel(savedTarget || "https://grok.com/");
    if (videoChatKind(savedTarget) === "grok") watchId = crypto.randomUUID();
    const listTabs = () => chrome.tabs.query({ url: videoChatMatchPatterns(savedTarget) });
    const prior = msg.automatic
      ? await waitIfGrokBusy({ listTabs, onProgress: msg.onProgress, log })
      : { ok: true, tabs: await listTabs() };
    if (!prior.ok) return { ok: false, waitFailure: prior, error: prior.error };
    grokTabId = await openCleanGrokTab(savedTarget, prior.tabs);
    if (msg.automatic && !msg.manual) {
      await checkWebEnabled();
      await checkWebProject(project);
    } else if (msg.automatic) {
      await checkWebProject(project);
    }
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: grokTabId },
        func: fillGrokComposer,
        args: [{
          text: chatText,
          watchId,
          imageBagKey: packed.key,
          imageUrls: [],
          characterDataUrls: grokCharacterUrls,
          automatic: !!msg.automatic,
          manual: !!msg.manual,
          clearFirst: true,
          freshChat: true,
          targetUrl: savedTarget || "",
        }],
      });
      fill = results?.[0]?.result || fill;
    } catch (e) {
      fill = { ok: false, filled: false, attached: 0, sent: false, error: e.message };
    }
  } finally {
    // This UUID belongs to this send only. Never leave its upload bytes for a later task.
    try { await chrome.storage.session.remove(packed.key); } catch { /* ignore */ }
  }
  const latest = await getProject(project.productId);
  if (latest && latest.fetchId === project.fetchId && latest.updatedAt === project.updatedAt) {
    const ready = webDraft ? fill.sent : fill.filled && fill.allFilesReady;
    await setProjectStatus(project.productId, ready ? ProjectStatus.GROK_PREPARED : project.status, {
      selectedImages: packed.sourceUrls,
      product: { ...project.product, selectedImages: packed.sourceUrls },
      prompts: {
        ...(project.prompts || {}),
        ...(grokCharacterUrls.length && pack ? { pack: { ...pack, format: "hybrid" } } : {}),
        localDraft: {
          ...(project.prompts?.localDraft || {}),
          masterPrompt: promptText,
          caption: msg.caption || project.prompts?.localDraft?.caption || pack?.caption || "",
          source: project.prompts?.localDraft?.source || "panel",
        },
      },
    });
  }

  const productGot = fill.productFiles || 0;
  const characterGot = fill.characterFiles || 0;
  const hadCharacter = fromPanel.length > 0 || storedCharacterUrls.length > 0;
  const imageNote = grokCharacterUrls.length
    ? `${productGot} ảnh sản phẩm và ${characterGot} ảnh nhân vật`
    : hadCharacter && !attachCharacter
      ? `${productGot} ảnh sản phẩm. Không gửi ảnh nhân vật vì video không có mặt người`
      : `${productGot} ảnh sản phẩm. Chưa có ảnh nhân vật đã lưu`;
  log(`[grok] fill ${project.productId} filled=${fill.filled} productImages=${productGot} characterImages=${characterGot} ui=${fill.attached || 0}/${fill.wanted || 0} sent=${fill.sent}${fill.error ? ` error=${fill.error}` : ""}`);
  let message = `Mở ${siteLabel === "Muse" ? "muse.ai" : "grok.com"} và đăng nhập, rồi bấm lại.`;
  if (fill.sent) message = `Đã gửi vào chat ${siteLabel}: ${imageNote}.`;
  else if (fill.error) message = fill.error;
  else if (fill.filled && !fill.allFilesReady) message = `Đã điền prompt nhưng chưa xác nhận đủ ảnh (${productGot}/${imageUrls.length} ảnh sản phẩm, ${characterGot}/${characterDataUrls.length} ảnh nhân vật; UI nhận ${fill.attached || 0}/${fill.wanted || imageUrls.length + characterDataUrls.length}${fill.inputFound === false ? "; chưa thấy ô tải" : ""}). Chưa gửi; kéo ảnh vào ô chat ${siteLabel} rồi gửi.`;
  else if (fill.filled && (productGot || characterGot)) message = `Đã điền prompt, ${imageNote}. Bấm gửi trên ${siteLabel}.`;
  else if (fill.filled && grokCharacterUrls.length && !characterGot) message = "Đã điền prompt. Ảnh nhân vật chưa gắn được.";
  else if (fill.filled) message = `Đã điền prompt vào ô chat ${siteLabel}. Ảnh chưa gắn được, nên chưa gửi. Kéo ảnh đã chọn vào ô rồi gửi.`;
  return {
    ok: true,
    masterPrompt: promptText,
    caption: draft.caption || "",
    selectedImages: project.selectedImages || [],
    fill,
    tabId: grokTabId || 0,
    watchId,
    site: siteLabel,
    warning: !fill.sent,
    message,
  };
}

async function checkWebEnabled() {
  if (!(await chrome.storage.local.get("webAuto")).webAuto) {
    throw new Error("Đã tắt tự động. Kiểm tra các tab trước khi chạy lại.");
  }
}

async function checkWebProject(project) {
  const latest = await getProject(project.productId);
  // Only fetchId = same scrape session. Do NOT compare updatedAt: saving prompt,
  // scrubbing selectedImages, or queue progress bumps updatedAt and falsely aborts
  // long ChatGPT / Grok-video waits with "Sản phẩm đã thay đổi".
  if (!latest || latest.fetchId !== project.fetchId) {
    throw new Error("Sản phẩm đã thay đổi (lấy lại / mở bản khác). Đã dừng để tránh gửi nhầm.");
  }
}

/** Gửi Master Prompt đã lưu. Không viết prompt mới. */
async function produceForTelegram(ref = {}) {
  const productId = ref?.productId || "";
  const project = productId ? await getProject(productId) : null;
  if (!project) return { ok: false, stopQueue: false, message: "Không thấy sản phẩm để gửi Grok." };
  const draft = project.prompts?.localDraft || project.prompts?.videos?.[0] || null;
  const masterPrompt = String(draft?.masterPrompt || "").trim();
  if (!masterPrompt) {
    return { ok: true, skipped: true, message: "Đã lấy sản phẩm. Chưa có prompt đã lưu." };
  }
  const progress = async (message) => {
    log(`[grok] ${productId} ${message}`);
    try { await ref.onProgress?.(message); } catch { /* ignore */ }
  };
  await progress("Đang gửi prompt đã lưu sang Grok…");
  const grok = await prepareGrok({
    productId: project.productId,
    fetchId: project.fetchId,
    masterPrompt,
    format: draft?.format,
    caption: draft?.caption || "",
    automatic: true,
    manual: true,
    onProgress: (note) => progress(note),
  });
  if (grok?.waitFailure) {
    return grokWaitFailure(grok.waitFailure, { sent: false, title: project.product?.title || productId, queued: true });
  }
  if (!grok?.ok) {
    const message = grok?.error || "Chưa gửi được Grok.";
    return { ok: false, stopQueue: false, message, note: message };
  }
  if (!grok.fill?.sent) {
    const message = grok.error || grok.message || "Chưa gửi được Grok. Kiểm tra tab Video.";
    return { ok: false, stopQueue: false, warning: true, message, note: message };
  }
  await progress("Đã gửi Grok. Đang chờ video…");
  const waited = await waitForGrokVideoReady({
    tabId: grok.tabId,
    watchId: grok.watchId,
    log,
    onProgress: (note) => progress(note),
    requireBusy: true,
  });
  if (!waited.ok) {
    return grokWaitFailure(waited, { sent: true, title: project.product?.title || productId, queued: true });
  }
  const title = project.product?.title || productId;
  const message = ["Video Grok đã xong", title, waited.detail || ""].filter(Boolean).join("\n");
  return {
    ok: true,
    videoReady: true,
    note: "Video Grok xong",
    message,
    phone: buildPhoneMessage({
      headline: "Video Grok đã xong",
      title,
      price: project.product?.priceDisplay || project.product?.price || "",
      pageUrl: project.product?.pageUrl || "",
      note: "Hàng đợi lấy sản phẩm tiếp.",
    }),
  };
}

function claimFetch() {
  if (fetchBusy) return false;
  fetchBusy = true;
  return true;
}

function releaseFetch() {
  fetchBusy = false;
}

const telegram = createTelegramBridge({
  log,
  claimFetch,
  releaseFetch,
  runFetch,
  listProjectIds,
  onQueueIdle: queueTab.closeIdle,
  onProduce: (ref) => produceForTelegram(ref),
});

async function fetchFromPanel(link, { continuePending = false, waitMs = DEFAULT_WAIT_MS } = {}) {
  if (!claimFetch()) {
    return { ok: false, status: "BUSY", message: "Đang lấy một sản phẩm khác." };
  }
  try {
    await pendingReady;
    const resume = continuePending ? pending : null;
    if (pending?.captcha && !continuePending) {
      return { ok: false, needCaptcha: true, status: "CAPTCHA_REQUIRED", message: "Hãy giải captcha và bấm Tiếp tục trước khi lấy sản phẩm khác." };
    }
    const target = resume?.link || link;
    const queueId = resume?.queueId || "";
    const fetched = await runFetch(target, { continuePending, waitMs, queueId });
    const result = await telegram.syncManualFetch(target, fetched, { continuePending, queueId });
    if (!result.stopQueue && !["CAPTCHA_REQUIRED", "BUSY"].includes(result.status)) telegram.kickAuto();
    if (result.status === "OK" && result.project && (queueId || result.webAuto || result.produced)) {
      result.project = await getProject(result.project.productId) || result.project;
    }
    return result;
  } finally {
    releaseFetch();
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;

  const reply = (p) => {
    Promise.resolve(p)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  };
  const promptRemoved = new Set([
    "GENERATE_PACK", "PREVIEW_NARRATION", "BUILD_CHATGPT_BUNDLE", "IMPORT_CHATGPT_JSON",
    "BUILD_LOCAL_PROMPT", "COMPOSE_SCRIPT", "PREPARE_GPT_WEB", "CAPTURE_CHATGPT_PROMPT",
    "SAVE_MASTER_PROMPT", "CLICK_CHATGPT_COPY", "GET_GPT_WEB_IMAGES", "PENDING_MASTER_PROMPT",
  ]);
  if (promptRemoved.has(msg.type)) {
    return reply({ ok: false, error: "Phần tạo prompt đã gỡ." });
  }

  if (msg.type === "FETCH_PRODUCT") {
    return reply(fetchFromPanel(msg.link, { waitMs: msg.waitMs || DEFAULT_WAIT_MS }));
  }

  if (msg.type === "FETCH_CONTINUE") {
    return reply(
      fetchFromPanel(msg.link || "", {
        continuePending: true,
        waitMs: msg.waitMs || 8000,
      })
    );
  }

  if (msg.type === "TELEGRAM_STATE") return reply(telegram.state());
  if (msg.type === "TELEGRAM_SAVE") return reply(telegram.saveSettings(msg));
  if (msg.type === "TELEGRAM_POLL") return reply(telegram.poll());
  if (msg.type === "TELEGRAM_OPEN_CAPTCHA") return reply(showQueueCaptcha(msg.id));
  if (msg.type === "TELEGRAM_FETCH_ONE") return reply(telegram.fetchOne(msg.id));
  if (msg.type === "TELEGRAM_FETCH_NEXT") return reply(telegram.fetchNext());
  if (msg.type === "TELEGRAM_DRAIN") return reply(telegram.beginDrain());
  if (msg.type === "TELEGRAM_REMOVE") {
    return reply((async () => {
      await pendingReady;
      const state = await telegram.removeItem(msg.id);
      if (!state.queue.some((row) => row.id === msg.id)) {
        await queueTab.clearCaptcha(msg.id);
        if (pending?.queueId === msg.id) await setPending(null);
      }
      return state;
    })());
  }
  if (msg.type === "TELEGRAM_CLEAR_DONE") return reply(telegram.clearFinished());
  if (msg.type === "TELEGRAM_RESET_CHAT") return reply(telegram.resetChat());
  if (msg.type === "TELEGRAM_PRODUCE") return reply(telegram.produceOne(msg.id));

  if (msg.type === "CANCEL_PENDING") {
    return reply((async () => {
      await pendingReady;
      if (fetchBusy) return { ok: false, error: "Đang lấy sản phẩm." };
      if (pending?.queueId) return { ok: false, error: "Vào Hàng đợi để xóa mục đang chờ." };
      await setPending(null);
      return { ok: true };
    })());
  }

  if (msg.type === "GET_PENDING") {
    return reply(pendingReady.then(() => ({ pending })));
  }

  if (msg.type === "GET_LOG") {
    return reply(logWrite.then(() => chrome.storage.local.get("actionLog")));
  }

  if (msg.type === "CLEAR_LOG") {
    return reply(updateLog(() => []).then(() => ({ ok: true })));
  }

  if (msg.type === "LIST_PROJECTS") {
    return reply(listProjects().then((projects) => ({
      ok: true,
      projects: projects.map(({ productId, status, product, selectedImages }) => ({
        productId, status, title: product?.title || "", galleryCount: product?.galleryCount || 0,
        selectedCount: selectedImages?.length || 0,
      })),
    })));
  }

  if (msg.type === "GET_PROJECT") {
    return reply(
      getProject(msg.productId).then(async (project) => {
        if (!project) return { ok: true, project: null };
        const saved = await applyBundledPrompt(project);
        return { ok: true, project: saved };
      })
    );
  }

  if (msg.type === "DELETE_PROJECT") {
    return reply(deleteProject(msg.productId).then(() => ({ ok: true })));
  }

  if (msg.type === "SET_SELECTED_IMAGES") {
    return reply((async () => {
      const project = await getProject(msg.productId);
      if (!project?.product) return { ok: false, error: "Chưa có sản phẩm." };
      const urls = resolveProductImageUrls(project.product, msg.urls || [], 8);
      if (!urls.length) {
        return { ok: false, error: "Ảnh đã chọn không thuộc sản phẩm này. Chọn lại trong gallery." };
      }
      const saved = await setSelectedImages(msg.productId, urls);
      await chrome.storage.local.set({ lastProduct: saved.product, lastProjectId: saved.productId });
      return { ok: true, project: saved, scrubbed: urls.length !== (msg.urls || []).length };
    })());
  }

  if (msg.type === "DOWNLOAD_SELECTED") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project?.product) return { ok: false, error: "Chưa có sản phẩm." };
        const urls = resolveProductImageUrls(
          project.product,
          msg.urls || project.selectedImages || [],
          8,
        );
        if (!urls.length) return { ok: false, error: "Chọn ít nhất 1 ảnh đúng sản phẩm này trước khi tải." };
        await setSelectedImages(project.productId, urls);
        const product = { ...project.product, productId: project.productId, selectedImages: urls };
        const pack = await saveSelectedPack(product, urls);
        if (!pack.ok) return pack;
        const saved = await setProjectStatus(project.productId, ProjectStatus.IMAGES_SELECTED, {
          packFolder: pack.folder,
          selectedImages: urls,
        });
        await chrome.storage.local.set({
          lastProduct: saved.product,
          lastPack: pack,
          lastProjectId: project.productId,
        });
        log(`[download] ${project.productId} selected=${pack.imageCount} → ${pack.folder}/images/selected`);
        return { ok: true, project: saved, pack };
      })()
    );
  }

  if (msg.type === "PREPARE_GROK") return reply(prepareGrok(msg));

  if (msg.type === "GENERATE_PRODUCT_STILL") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["openaiApiKey"]);
        const apiKey = String(stored.openaiApiKey || "").trim();
        if (!apiKey) return { ok: false, error: "Chưa có API key. Mở Nâng cao và dán key OpenAI." };
        const project = msg.productId ? await getProject(msg.productId) : null;
        const urls = (msg.imageUrls || project?.selectedImages || []).filter(Boolean).slice(0, 6);
        if (!urls.length) return { ok: false, error: "Chọn ảnh sản phẩm gốc trước (tối đa 6)." };
        const angleCount = Math.min(4, Math.max(1, Number(msg.angles) || 4));
        const views = PRODUCT_ANGLE_VIEWS.slice(0, angleCount);
        log(`[gpt-image] angles=${views.length} refs=${urls.length} model=${BEST_IMAGE_MODEL}`);
        const blobs = await fetchImageBlobs(urls, { limit: 6 });
        if (!blobs.length) return { ok: false, error: "Không tải được ảnh SP từ CDN. Thử «Tải ảnh đã chọn» rồi gen lại." };
        const quality = msg.quality === "max" || msg.quality === "xhigh" ? msg.quality : "high";
        let lastError = "";
        for (const model of IMAGE_MODEL_FALLBACKS) {
          try {
            const custom = String(msg.prompt || "").trim();
            const stills = custom
              ? [{ id: "custom", label: "Tuỳ chỉnh", prompt: custom, ...(await editProductStill({ apiKey, images: blobs, prompt: custom, model, quality })) }]
              : await editProductAngles({ apiKey, images: blobs, views, model, quality });
            const folder = `AffiliateStudio/${project?.productId || "still"}`;
            for (const still of stills) {
              try {
                await chrome.downloads.download({
                  url: still.dataUrl,
                  filename: `${folder}/gpt-angle-${still.id}-${Date.now()}.png`,
                  saveAs: false,
                  conflictAction: "uniquify",
                });
              } catch (e) {
                log(`[gpt-image] download skip: ${e.message}`);
              }
            }
            if (project?.productId) {
              const prev = project.prompts || {};
              const rows = stills.map((still) => ({
                at: new Date().toISOString(),
                id: still.id,
                label: still.label,
                model: still.model,
                dataUrl: still.dataUrl,
                prompt: still.prompt,
                refs: blobs.length,
              }));
              await setProjectStatus(project.productId, project.status, {
                prompts: {
                  ...prev,
                  generatedStills: [
                    ...(Array.isArray(prev.generatedStills) ? prev.generatedStills : []),
                    ...rows,
                  ].slice(-12),
                },
              });
            }
            log(`[gpt-image] ok angles=${stills.length} model=${stills[0]?.model} refs=${blobs.length}`);
            return {
              ok: true,
              model: stills[0]?.model || model,
              stills: stills.map((s) => ({ id: s.id, label: s.label, dataUrl: s.dataUrl, model: s.model })),
              dataUrl: stills[0]?.dataUrl || "",
              refs: blobs.length,
              message: `Đã tạo ${stills.length} góc SP (kiểu v2.6.27) bằng ${stills[0]?.model || model} từ ${blobs.length} ảnh gốc.`,
            };
          } catch (e) {
            lastError = e.message || String(e);
            log(`[gpt-image] fail ${model}: ${lastError}`);
            if (!/model|not found|invalid|does not exist|unsupported/i.test(lastError)) break;
          }
        }
        return { ok: false, error: lastError || "GPT Images lỗi." };
      })()
    );
  }

  if (msg.type === "SAVE_PROMPT") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project) return { ok: false, error: "Chưa có sản phẩm." };
        if (msg.fetchId && msg.fetchId !== project.fetchId) {
          return { ok: false, error: "Sản phẩm đã thay đổi. Mở lại trong Lịch sử." };
        }
        const masterPrompt = String(msg.masterPrompt || "").trim();
        const caption = String(msg.caption || "").trim();
        const previous = project.prompts?.localDraft || {};
        const changed = masterPrompt !== String(previous.masterPrompt || "").trim()
          || caption !== String(previous.caption || "").trim();
        const settled = new Set([
          ProjectStatus.GROK_PREPARED,
          ProjectStatus.VIDEO_READY,
          ProjectStatus.REVIEWED,
          ProjectStatus.PUBLISHED,
        ]);
        let status = project.status;
        if (masterPrompt && (changed || !settled.has(project.status))) status = ProjectStatus.PROMPT_READY;
        else if (!masterPrompt && project.status === ProjectStatus.PROMPT_READY) {
          status = (project.selectedImages || []).length
            ? ProjectStatus.IMAGES_SELECTED
            : ProjectStatus.PRODUCT_READY;
        }
        const prompts = {
          ...(project.prompts || {}),
          localDraft: {
            ...previous,
            variant: previous.variant || 1,
            duration: previous.duration || 30,
            aspect: previous.aspect || "9:16",
            masterPrompt,
            caption,
            source: changed ? "panel" : (previous.source || "panel"),
          },
        };
        if (prompts.pack) prompts.pack = { ...prompts.pack, caption };
        const saved = await setProjectStatus(project.productId, status, { prompts });
        log(`[prompt] lưu ${project.productId} ${masterPrompt ? masterPrompt.length + " ký tự" : "trống"}`);
        return {
          ok: true,
          project: saved,
          message: masterPrompt ? "Đã lưu prompt." : "Đã lưu. Prompt đang trống.",
        };
      })()
    );
  }

  if (msg.type === "SAVE_PACK_DRAFT") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        if (!project?.prompts?.pack) return { ok: false, error: "Chưa có bản nội dung." };
        const incoming = msg.pack || {};
        if (incoming.boundProductId && incoming.boundProductId !== project.productId) {
          return { ok: false, error: "Bản nội dung không thuộc sản phẩm đang mở." };
        }
        if (incoming.variantId && incoming.variantId !== project.prompts.pack.variantId) {
          return { ok: false, error: "Đã có bản nội dung mới hơn. Mở lại dự án để chỉnh sửa." };
        }
        const pack = {
          ...project.prompts.pack,
          ...incoming,
          boundProductId: project.productId,
        };
        const masterPrompt = String(msg.masterPrompt || "");
        const history = (project.prompts.history || []).map((row) =>
          row.variantId === pack.variantId
            ? {
                ...row,
                hook: pack.hook,
                concept: pack.concept,
                dialogue: pack.voiceScript,
                caption: pack.caption,
                environment: pack.environment,
                camera: pack.cameraNotes,
                cta: (pack.scenes || []).at(-1)?.dialogue || row.cta,
              }
            : row
        );
        const saved = await setProjectStatus(project.productId, project.status, {
          prompts: {
            ...project.prompts,
            pack,
            history,
            localDraft: {
              ...(project.prompts.localDraft || {}),
              masterPrompt,
              caption: pack.caption || "",
              duration: pack.duration || project.prompts.localDraft?.duration || 15,
              source: "gpt_pack",
            },
          },
        });
        return { ok: true, project: saved };
      })()
    );
  }

  if (msg.type === "MARK_WATCHED") {
    return reply(
      (async () => {
        const project = await getProject(msg.productId);
        const pack = project?.prompts?.pack;
        if (!pack) return { ok: false, error: "Chưa có bản nội dung để xác nhận." };
        if (pack.boundProductId && pack.boundProductId !== project.productId) {
          return { ok: false, error: "Bản nội dung không thuộc sản phẩm đang mở." };
        }
        const compliance = (pack.compliance || []).map((row) =>
          row.item === "Video thật"
            ? { item: "Video thật", status: "pass", note: "Người dùng xác nhận đã xem video render." }
            : row
        );
        const next = { ...pack, watched: true, publishState: "READY_TO_PUBLISH", compliance };
        const saved = await setProjectStatus(project.productId, project.status, {
          prompts: { ...project.prompts, pack: next },
        });
        return { ok: true, project: saved, pack: next };
      })()
    );
  }

  if (msg.type === "ASSIGN_CHARACTER") {
    return reply(
      (async () => {
        const existing = msg.productId ? await getProject(msg.productId) : null;
        if (!existing) return { ok: false, error: "Chưa có sản phẩm để gắn nhân vật." };
        const project = await setProjectStatus(existing.productId, existing.status, {
          characterId: msg.characterId || null,
          characterDisabled: !msg.characterId,
        });
        return { ok: true, project };
      })()
    );
  }

  if (msg.type === "LIST_CHARACTERS") {
    return reply(listCharacters().then((characters) => ({ ok: true, characters })));
  }

  if (msg.type === "SAVE_CHARACTER") {
    return reply(
      (async () => {
        const character = await putCharacter(msg.character);
        let project = null;
        if (msg.productId) {
          const existing = await getProject(msg.productId);
          if (existing) {
            project = await setProjectStatus(existing.productId, existing.status, {
              characterId: character.id,
              characterDisabled: false,
            });
          }
        }
        return { ok: true, character, project };
      })()
    );
  }

  if (msg.type === "DELETE_CHARACTER") {
    return reply(deleteCharacter(msg.id).then(() => ({ ok: true })));
  }

  if (msg.type === "OPEN_CHATGPT") {
    return reply(
      (async () => {
        const stored = await chrome.storage.local.get(["chatgptProjectUrl"]);
        const tabId = await openChatGptTarget(msg.targetUrl || stored.chatgptProjectUrl);
        return { ok: true, tabId };
      })()
    );
  }

  if (msg.type === "GET_VERSION") {
    sendResponse({ version: VERSION });
    return;
  }
});

telegram.warm().catch((e) => log(`[telegram] ${e.message}`));

