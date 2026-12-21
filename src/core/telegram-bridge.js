/**
 * Telegram queue for Affiliate Studio.
 * Polls getUpdates, stores a product queue, and fetches one product at a time
 * through the existing runFetch path.
 */

import {
  buildPhoneMessage,
  classifyIncoming,
  commandOf,
  deleteWebhook,
  extractTikTokLinks,
  fetchStatusNote,
  friendlyTelegramError,
  getMe,
  getUpdates,
  helpText,
  linkKey,
  productIdFromUrl,
  queueSummary,
  resolveTikTokUrl,
  sendPhotoFromUrl,
  sendText,
  statusReport,
  summarizeEnqueue,
  tgEscape,
} from "./telegram.js";

const ALARM = "telegram-poll";
const NEXT = "telegram-next";
const MAX_QUEUE = 80;
const TERMINAL = new Set(["ready", "duplicate", "failed"]);
// Only migrate the two timeout messages written by older versions.
const LEGACY_GROK_TIMEOUT = /^(?:⏳\s*Chưa xác nhận video Grok xong\.\s*)?Hết thời gian chờ video Grok\./i;
// Older builds saved production errors as "ready". Keep these rows for inspection,
// without automatically replaying a possibly billed generation.
const NEEDS_REVIEW = /hết thời gian chờ video|chưa xác nhận video|tab Grok đã đóng|chưa thấy video Grok|bị gián đoạn|viết thoại gặp lỗi|chưa tạo được prompt|chưa gửi được Grok|chưa gửi Grok|chưa thấy ô nhập|Grok báo lỗi|chưa có ảnh để tạo prompt/i;

function randomPairCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function normalizeConfig(raw) {
  const src = raw || {};
  return {
    enabled: !!src.enabled,
    autoFetch: src.autoFetch !== false,
    autoProduce: src.autoProduce !== false,
    token: String(src.token || ""),
    chatId: src.chatId ? String(src.chatId).trim() : null,
    pairCode: String(src.pairCode || "") || randomPairCode(),
    pendingPair: src.pendingPair && src.pendingPair.chatId ? src.pendingPair : null,
    botUsername: String(src.botUsername || ""),
    offset: Number(src.offset) || 0,
  };
}

function coverUrl(product) {
  return product?.selectedImages?.[0] || product?.coverImages?.[0] || product?.gallery?.[0] || "";
}

function patchItem(queue, id, patch) {
  return queue.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item));
}

// Serialize only read-modify-write operations. Network calls stay outside this lock.
function serialWriter() {
  let tail = Promise.resolve();
  return (task) => {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  };
}

const isUnfinished = (item) => ["pending", "fetching", "producing"].includes(item.status);

export function createTelegramBridge({ log, claimFetch, releaseFetch, runFetch, listProjectIds, onQueueIdle, onProduce }) {
  let ingestInFlight = false;
  let stepping = false;
  let listenLoopOn = false;
  let bootPromise = null;

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  const writeQueue = serialWriter();
  const writeConfig = serialWriter();
  const writeHold = serialWriter();

  function updateQueue(edit) {
    return writeQueue(async () => {
      const queue = await loadQueue();
      const next = edit(queue);
      if (next !== queue) {
        await chrome.storage.local.set({ telegramQueue: next });
        if (onQueueIdle && !next.some(isUnfinished)) {
          try {
            await onQueueIdle();
          } catch {
            log("Không thể đóng tab TikTok của hàng đợi.");
          }
        }
      }
      return next;
    });
  }

  function updateItem(id, patch) {
    return updateQueue((queue) => patchItem(queue, id, patch));
  }

  function boot() {
    bootPromise ??= updateQueue((queue) => {
      const recovered = queue.map((row) => {
        if (row.status === "fetching") return { ...row, status: "pending", note: "Lấy dở, xếp lại.", updatedAt: Date.now() };
        if (row.status === "producing") return { ...row, status: "review", note: "Bị gián đoạn. Kiểm tra Grok trước khi thử lại.", updatedAt: Date.now() };
        if (row.status === "ready" && NEEDS_REVIEW.test(row.note || "")) return { ...row, status: "review" };
        return row;
      });
      return recovered.some((row, i) => row !== queue[i]) ? recovered : queue;
    }).catch((error) => {
      bootPromise = null;
      throw error;
    });
    return bootPromise;
  }

  async function loadCfg() {
    const data = await chrome.storage.local.get("telegramConfig");
    return normalizeConfig(data.telegramConfig);
  }

  function changeConfig(edit) {
    return writeConfig(async () => {
      const patch = edit(await loadCfg());
      if (!patch) return null;
      const next = normalizeConfig(patch);
      await chrome.storage.local.set({ telegramConfig: next });
      return next;
    });
  }

  async function loadQueue() {
    const data = await chrome.storage.local.get("telegramQueue");
    return Array.isArray(data.telegramQueue) ? data.telegramQueue : [];
  }

  async function drainingFlag() {
    const data = await chrome.storage.local.get("telegramDraining");
    return !!data.telegramDraining;
  }

  async function setDraining(on) {
    await chrome.storage.local.set({ telegramDraining: !!on });
  }

  function pipelineHold() {
    // A previous worker can leave a timeout even after this worker has booted.
    // Never lift holds for authentication, billing, closed tabs or other errors.
    return writeHold(async () => {
      const data = await chrome.storage.local.get("telegramHold");
      const hold = String(data.telegramHold || "");
      if (!LEGACY_GROK_TIMEOUT.test(hold.trim())) return hold;
      await chrome.storage.local.remove("telegramHold");
      const cfg = await loadCfg();
      if (!stepping && cfg.enabled && (cfg.autoFetch || await drainingFlag()) &&
          (await loadQueue()).some(row => row.status === "pending")) scheduleNext();
      return "";
    });
  }

  function clearHold() {
    return writeHold(() => chrome.storage.local.remove("telegramHold"));
  }

  function safeLog(cfg, line) {
    const token = cfg?.token || "";
    const text = token ? String(line).split(token).join("…") : String(line);
    log(`[telegram] ${text.slice(0, 300)}`);
  }

  async function safeSend(cfg, text, { html = false } = {}) {
    if (!cfg?.enabled || !cfg.token || !cfg.chatId || !text) return;
    const value = html ? String(text) : tgEscape(text);
    if (!value.trim()) return;
    try {
      await sendText(cfg.token, cfg.chatId, value);
    } catch (error) {
      safeLog(cfg, friendlyTelegramError(error));
    }
  }

  function publicState(cfg, queue) {
    const pendingCount = queue.filter((item) => isUnfinished(item) || item.status === "captcha").length;
    return {
      ok: true,
      enabled: cfg.enabled,
      autoFetch: cfg.autoFetch,
      autoProduce: cfg.autoProduce !== false,
      hasToken: !!cfg.token,
      botUsername: cfg.botUsername || "",
      chatId: cfg.chatId || null,
      pairCode: cfg.pairCode || "",
      pendingPair: cfg.pendingPair || null,
      listening: listenLoopOn,
      pendingCount,
      queue: queue.map((item) => ({
        id: item.id,
        url: item.url,
        productId: item.productId || "",
        title: item.title || "",
        status: item.status,
        note: item.note || "",
        skipFetch: !!item.skipFetch,
        createdAt: item.createdAt || 0,
      })),
    };
  }

  async function state() {
    await boot();
    const snap = publicState(await loadCfg(), await loadQueue());
    snap.hold = await pipelineHold();
    return snap;
  }

  async function ensureAlarm() {
    const cfg = await loadCfg();
    if (cfg.enabled && cfg.token) {
      chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
    } else {
      await chrome.alarms.clear(ALARM);
      await chrome.alarms.clear(NEXT);
      await setDraining(false);
    }
  }

  function scheduleNext() {
    chrome.alarms.create(NEXT, { when: Date.now() + 2000 });
  }

  async function enqueueResolved(cfg, links) {
    const linksReady = [];
    for (const link of links) {
      const url = link.productId ? link.url : await resolveTikTokUrl(link.url);
      linksReady.push({ url, key: linkKey(url), productId: productIdFromUrl(url) });
    }
    const known = new Set(await listProjectIds());
    const rows = [];
    const queue = await updateQueue((current) => {
      let next = current.slice();
      for (const link of linksReady) {
        const verdict = classifyIncoming(link, next, known);
        if (verdict === "duplicate_queue") {
          rows.push({ action: verdict, url: link.url });
          continue;
        }
        if (verdict === "retry") {
          const target = next.find((item) => (TERMINAL.has(item.status) || item.status === "review") &&
            (item.key === link.key || (link.productId && item.productId === link.productId)));
          if (target) {
            next = patchItem(next, target.id, {
              ...link, productId: link.productId || target.productId || "", status: "pending", note: "",
            });
            rows.push({ action: "retry", url: link.url });
            continue;
          }
        }
        if (next.length >= MAX_QUEUE) {
          const index = next.findIndex((row) => TERMINAL.has(row.status));
          if (index < 0) {
            rows.push({ action: "full", url: link.url });
            continue;
          }
          next.splice(index, 1);
        }
        next.push({
          ...link, id: crypto.randomUUID(), title: "", status: "pending",
          targetChatId: cfg.chatId ? String(cfg.chatId) : null,
          note: verdict === "again" ? "Lấy lại toàn bộ rồi tạo video" : "",
          createdAt: Date.now(), updatedAt: Date.now(),
        });
        rows.push({ action: verdict === "again" ? "again" : "queued", url: link.url });
      }
      return next;
    });
    const pendingCount = queue.filter((item) => item.status === "pending").length;
    await safeSend(cfg, summarizeEnqueue(rows, pendingCount, {
      autoFetch: cfg.autoFetch !== false,
      autoProduce: cfg.autoProduce !== false,
    }), { html: true });
    const queued = rows.filter((row) => row.action === "queued" || row.action === "retry" || row.action === "again").length;
    const dup = rows.filter((row) => row.action === "duplicate_queue").length;
    safeLog(cfg, `xếp ${queued}, trùng ${dup}`);
    return queue;
  }

  async function handleMessage(cfg, message) {
    if (!message?.chat || message.chat.type !== "private") return cfg;
    const chatId = String(message.chat.id);
    const text = message.text || message.caption || "";
    const typedRaw = String(text || "").trim();
    const fromName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || message.chat?.first_name || "";
    const username = message.from?.username || message.chat?.username || "";

    let justBound = false;
    if (!cfg.chatId) {
      const pairMatch = typedRaw.match(/^(?:\/pair\s+|\/start\s+)?([A-Z0-9]{6})$/i);
      const supplied = pairMatch ? pairMatch[1].toUpperCase() : "";
      if (supplied && cfg.pairCode && supplied === cfg.pairCode.toUpperCase()) {
        cfg = await changeConfig((latest) =>
          latest.enabled && latest.token === cfg.token && !latest.chatId
            ? { ...latest, chatId, pendingPair: null }
            : null);
        if (!cfg) return null;
        justBound = true;
        await safeSend(cfg, "<b>Đã ghép nối thành công với TikTok Affiliate Studio!</b>\nGửi link TikTok Shop để xếp hàng đợi.", { html: true });
        return cfg;
      }
      // Record as pending pair — NEVER auto-bind or process links from an unconfirmed chat!
      await changeConfig((latest) =>
        !latest.chatId
          ? { ...latest, pendingPair: { chatId, fromName, username, at: Date.now() } }
          : null);
      await sendText(
        cfg.token,
        chatId,
        "<b>Chưa xác nhận ghép nối</b>\nMở tab <b>Telegram</b> trên TikTok Affiliate Studio để bấm <b>Xác nhận ghép nối</b> hoặc gửi lệnh <code>/pair MÃ_6_KÝ_TỰ</code>.",
        { html: true },
      ).catch(() => {});
      return cfg;
    }
    if (String(chatId) !== String(cfg.chatId)) return cfg;

    const typed = String(text || "").trim();
    const command = commandOf(text) || (typed === "Hàng đợi" ? "/status" : typed === "Hướng dẫn" ? "/help" : "");
    if (command === "/queue" || command === "/status") {
      await safeSend(cfg, statusReport({
        queue: await loadQueue(),
        hold: await pipelineHold(),
        autoFetch: cfg.autoFetch,
        autoProduce: cfg.autoProduce,
        botUsername: cfg.botUsername,
      }), { html: true });
      return cfg;
    }
    if (command === "/help" || command === "/start") {
      await safeSend(cfg, helpText(), { html: true });
      return cfg;
    }
    const links = extractTikTokLinks(text);
    if (!links.length) {
      if (justBound || command) await safeSend(cfg, helpText(), { html: true });
      else await safeSend(cfg, "<b>Chưa thấy link TikTok Shop</b>\nGửi vt.tiktok.com hoặc /view/product/…\nBấm Hàng đợi hoặc Hướng dẫn.", { html: true });
      return cfg;
    }
    if (justBound) await safeSend(cfg, helpText(), { html: true });
    await enqueueResolved(cfg, links);
    return cfg;
  }

  async function ingest(timeoutSec = 0) {
    if (ingestInFlight) return "busy";
    ingestInFlight = true;
    let cfg = null;
    try {
      await boot();
      cfg = await loadCfg();
      if (!cfg.enabled || !cfg.token) return "off";
      const updates = await getUpdates(cfg.token, cfg.offset, timeoutSec);
      for (const update of updates || []) {
        const latest = await loadCfg();
        if (!latest.enabled || latest.token !== cfg.token || latest.chatId !== cfg.chatId) return "changed";
        cfg = await handleMessage(latest, update.message);
        if (!cfg) return "changed";
        const saved = await changeConfig((current) =>
          current.token === cfg.token ? { ...current, offset: update.update_id + 1 } : null);
        if (!saved || !saved.enabled || saved.chatId !== cfg.chatId) return "changed";
        cfg = saved;
      }
      return "ok";
    } catch (error) {
      safeLog(cfg, friendlyTelegramError(error));
      return "error";
    } finally {
      ingestInFlight = false;
    }
  }

  function ensureListenLoop() {
    if (listenLoopOn) return;
    listenLoopOn = true;
    void (async () => {
      try {
        while (true) {
          const cfg = await loadCfg();
          if (!cfg.enabled || !cfg.token) break;
          const result = await ingest(20);
          if (result === "off") break;
          if (result === "changed") continue;
          if (result === "busy") {
            await delay(400);
            continue;
          }
          if (result === "error") {
            await delay(3000);
            continue;
          }
          const fresh = await loadCfg();
          if (fresh.enabled && (fresh.autoFetch || (await drainingFlag()))) {
            void stepQueue(await drainingFlag()).catch((error) => safeLog(fresh, error.message));
          }
        }
      } finally {
        listenLoopOn = false;
      }
    })();
  }

  async function applyResult(id, result, url, produce = false) {
    const queue = await loadQueue();
    const item = queue.find((row) => row.id === id);
    if (!item) return;
    const product = result?.product;
    const productId = product?.productId && product.productId !== "unknown" ? product.productId : item.productId || "";
    let status = "failed";
    const cfg = await loadCfg();
    if (result?.status === "OK") status = cfg.enabled && cfg.autoProduce && onProduce && produce ? "producing" : "ready";
    else if (result?.status === "PARTIAL") status = "partial";
    else if (result?.status === "CAPTCHA_REQUIRED") status = "captcha";
    else if (result?.status === "BUSY") status = "pending";
    else if (result?.status === "duplicate") status = "duplicate";
    const pageUrl = status === "captcha" ? item.url : product?.pageUrl || url || item.url;
    await updateItem(id, {
      status,
      productId,
      title: product?.title || item.title || "",
      url: pageUrl,
      key: linkKey(pageUrl),
      note: String(result?.message || result?.error || "").slice(0, 240),
    });
    if (result?.status === "BUSY") return;
    const willProduce = !!(cfg.enabled && cfg.autoProduce && onProduce && produce && result?.status === "OK");
    const note = fetchStatusNote({ ...item, url: pageUrl }, result, { willProduce });
    const cover = result?.status === "OK" ? coverUrl(product) : "";
    if (cover && cfg.enabled && cfg.token && cfg.chatId) {
      try {
        await sendPhotoFromUrl(cfg.token, cfg.chatId, cover, note, { html: true });
        return;
      } catch (error) {
        safeLog(cfg, `ảnh bìa: ${friendlyTelegramError(error)}`);
      }
    }
    await safeSend(cfg, note, { html: true });
  }

  async function produceItem(id, productId, fresh, webAuto) {
    const before = (await loadQueue()).find((row) => row.id === id);
    await updateItem(id, { status: "producing", note: "Đang tạo prompt cho Grok" });
    await safeSend(await loadCfg(), buildPhoneMessage({
      headline: "Đang tạo prompt",
      title: before?.title || productId || "",
    }), { html: true });
    let produced;
    let lastWaitPing = 0;
    try {
      produced = await onProduce({
        productId,
        fresh,
        ...(webAuto == null ? {} : { webAuto }),
        onProgress: async (note) => {
          const text = String(note || "").slice(0, 180);
          if (!text) return;
          await updateItem(id, { status: "producing", note: text });
          const now = Date.now();
          // Telegram: at most every ~90s while waiting on Grok video.
          if (/Grok|video|%|đang tạo/i.test(text) && now - lastWaitPing > 90000) {
            lastWaitPing = now;
            await safeSend(await loadCfg(), text);
          }
        },
      });
    } catch (error) {
      produced = { ok: false, stopQueue: true, message: error.message || "Lỗi khi tạo prompt." };
    }
    const note = String(produced?.note || produced?.message || "Đã xử lý").slice(0, 180);
    const success = produced?.ok && !produced.warning && !produced.stopQueue;
    await updateItem(id, { status: success ? "ready" : "review", note });
    if (produced?.stopQueue) {
      await writeHold(() => chrome.storage.local.set({ telegramHold: produced.message || "Tạm dừng hàng đợi." }));
      await setDraining(false);
    }
    await sendProduced(produced);
    return produced;
  }

  async function finishFetch(id, result, url) {
    await applyResult(id, result, url, true);
    const cfg = await loadCfg();
    if (result?.status !== "OK") return result;
    if (!cfg.enabled || !cfg.autoProduce || !onProduce) {
      await updateItem(id, { status: "ready" });
      return result;
    }
    const productId = result.project?.productId || result.product?.productId || "";
    const produced = await produceItem(id, productId, true, result.webAuto);
    return { ...result, produced: true, stopQueue: !!produced?.stopQueue, message: produced?.message || result.message };
  }

  async function runItem(id) {
    if (!claimFetch()) {
      return { ok: false, status: "BUSY", skipped: "busy", message: "Đang lấy một sản phẩm khác." };
    }
    try {
      const queue = await loadQueue();
      const item = queue.find((row) => row.id === id);
      if (!item) return { ok: false, error: "Không còn trong hàng đợi." };
      const resumeCaptcha = item.status === "captcha";
      let url = item.url;
      if (!item.productId && !resumeCaptcha) url = await resolveTikTokUrl(item.url);
      const productId = item.productId || productIdFromUrl(url);
      const latest = await loadQueue();
      if (!latest.some((row) => row.id === id)) return { ok: false, error: "Đã xóa khỏi hàng đợi." };
      const busy = latest.find((row) =>
        row.id !== item.id &&
        productId &&
        row.productId === productId &&
        (row.status === "pending" || row.status === "fetching" || row.status === "captcha")
      );
      if (busy) {
        await updateItem(item.id, {
          status: "duplicate",
          productId,
          url,
          key: linkKey(url),
          note: "Link này đang chờ xử lý",
        });
        await safeSend(await loadCfg(), "<b>Link này đang được xử lý</b>\nKhông xếp thêm.", { html: true });
        return { ok: true, status: "duplicate" };
      }
      await updateItem(item.id, { status: "fetching", url, productId: productId || "", note: "Đang lấy trên TikTok" });
      await safeSend(await loadCfg(), buildPhoneMessage({
        headline: resumeCaptcha ? "Đang lấy lại sau captcha" : "Đang lấy sản phẩm",
        title: item.title || "",
        pageUrl: url,
      }), { html: true });
      let result;
      try {
        result = await runFetch(url, { waitMs: resumeCaptcha ? 8000 : 20000, queueId: item.id, resumeCaptcha });
      } catch (error) {
        result = { ok: false, status: "FAILED", error: error.message, message: error.message };
      }
      return await finishFetch(item.id, result, url);
    } finally {
      releaseFetch();
    }
  }

  async function stepQueue(force) {
    await boot();
    if (stepping) return { ok: false, skipped: "busy", status: "BUSY", message: "Đang lấy một sản phẩm khác." };
    stepping = true;
    try {
      const held = await pipelineHold();
      if (held) return { ok: false, skipped: "hold", status: "HOLD", message: held };
      const queue = await loadQueue();
      const item = queue.find((row) => row.status === "pending");
      if (!item) {
        await setDraining(false);
        return { ok: true, empty: true };
      }
      const result = await runItem(item.id);
      if (result?.skipped === "busy") {
        if (force || (await drainingFlag()) || (await loadCfg()).autoFetch) scheduleNext();
        return result;
      }
      const after = await loadQueue();
      const more = after.some((row) => row.status === "pending");
      const keep = !result?.stopQueue && more && (force || (await drainingFlag()) || (await loadCfg()).autoFetch);
      if (result?.stopQueue || !more) await setDraining(false);
      if (keep) scheduleNext();
      return result;
    } finally {
      stepping = false;
    }
  }

  async function poll() {
    ensureListenLoop();
    if (!ingestInFlight) await ingest(0);
    return state();
  }

  async function warm() {
    await ensureAlarm();
    ensureListenLoop();
    return state();
  }

  async function saveSettings({ token, enabled, autoFetch, autoProduce, resetChat, chatId }) {
    const cfg = await loadCfg();
    const next = { ...cfg };
    if (typeof enabled === "boolean") next.enabled = enabled;
    if (typeof autoFetch === "boolean") next.autoFetch = autoFetch;
    if (typeof autoProduce === "boolean") next.autoProduce = autoProduce;
    if (resetChat) next.chatId = null;
    const explicitChatId = chatId !== undefined ? String(chatId || "").trim() : undefined;
    const incoming = String(token || "").trim();
    if (incoming) {
      try {
        const me = await getMe(incoming);
        // Never auto-call deleteWebhook on save — user must click explicit "Xóa Webhook" if needed.
        next.token = incoming;
        next.botUsername = me?.username || "";
      } catch (error) {
        return { ok: false, error: friendlyTelegramError(error) };
      }
    }
    if (next.enabled && !next.token) return { ok: false, error: "Dán token từ @BotFather trước khi bật." };
    await changeConfig((current) => {
      const changedBot = !!incoming && incoming !== current.token;
      let resolvedChat = resetChat || changedBot ? null : current.chatId;
      if (explicitChatId !== undefined) resolvedChat = explicitChatId || null;
      return {
        ...current,
        enabled: next.enabled,
        autoFetch: next.autoFetch,
        autoProduce: next.autoProduce,
        token: incoming || current.token,
        botUsername: incoming ? next.botUsername : current.botUsername,
        chatId: resolvedChat,
        pendingPair: resolvedChat || resetChat || changedBot ? null : current.pendingPair,
        pairCode: current.pairCode || randomPairCode(),
        offset: changedBot ? 0 : current.offset,
      };
    });
    await ensureAlarm();
    if (next.enabled && next.token) ensureListenLoop();
    return state();
  }

  async function deleteWebhookManual() {
    const cfg = await loadCfg();
    if (!cfg.token) return { ok: false, error: "Chưa có token Telegram." };
    try {
      await deleteWebhook(cfg.token);
      return { ...(await state()), ok: true, message: "Đã xóa Webhook thành công. Bot sẵn sàng chạy chế độ polling." };
    } catch (error) {
      return { ok: false, error: friendlyTelegramError(error) };
    }
  }

  async function confirmPendingPair() {
    const cfg = await loadCfg();
    if (!cfg.pendingPair?.chatId) return { ok: false, error: "Không có yêu cầu ghép nối nào đang chờ." };
    const chatId = String(cfg.pendingPair.chatId);
    const updated = await changeConfig((current) => ({
      ...current,
      chatId,
      pendingPair: null,
    }));
    await safeSend(updated, "<b>Đã xác nhận ghép nối từ TikTok Affiliate Studio!</b>\nBạn có thể gửi link TikTok Shop ngay bây giờ.", { html: true });
    return { ...(await state()), ok: true, message: `Đã xác nhận ghép nối Chat ID ${chatId}.` };
  }

  async function rejectPendingPair() {
    await changeConfig((current) => ({ ...current, pendingPair: null }));
    return { ...(await state()), ok: true };
  }

  async function regeneratePairCode() {
    const pairCode = randomPairCode();
    await changeConfig((current) => ({ ...current, pairCode }));
    return { ...(await state()), ok: true, pairCode };
  }

  async function fetchOne(id) {
    await boot();
    const queue = await loadQueue();
    const item = queue.find((row) => row.id === id);
    if (!item) return { ok: false, error: "Không còn trong hàng đợi." };
    const result = await runItem(id);
    const cfg = await loadCfg();
    if (!result?.stopQueue && result?.skipped !== "busy" && (cfg.autoFetch || await drainingFlag())) scheduleNext();
    const snap = await state();
    return {
      ...snap,
      fetchStatus: result?.status || "",
      message: result?.message || "",
      error: result?.error || "",
      ok: !result?.stopQueue && (result?.status === "OK" || result?.status === "PARTIAL" || result?.status === "duplicate" || result?.ok === true),
    };
  }

  async function beginDrain() {
    await clearHold();
    await setDraining(true);
    if (stepping) scheduleNext();
    else {
      const result = await stepQueue(true);
      if (result.stopQueue) {
        return { ...(await state()), ok: false, error: result.message };
      }
    }
    return { ...(await state()), started: true };
  }

  async function removeItem(id) {
    await updateQueue((queue) => queue.filter((item) => item.id !== id || ["fetching", "producing"].includes(item.status)));
    return state();
  }

  async function clearFinished() {
    await updateQueue((queue) => queue.filter((item) => item.status !== "ready" && item.status !== "duplicate"));
    return state();
  }

  async function resetChat() {
    await changeConfig((cfg) => ({ ...cfg, chatId: null }));
    return state();
  }

  async function syncManualFetch(link, result, { continuePending = false, queueId = "" } = {}) {
    await boot();
    const queue = await loadQueue();
    const productId = result?.product?.productId || productIdFromUrl(link);
    const key = linkKey(link);
    const item = queue.find((row) => {
      if (queueId) return row.id === queueId && ["partial", "captcha", "failed"].includes(row.status);
      if (!["pending", "captcha", "partial"].includes(row.status)) return false;
      return row.key === key || (productId && row.productId === productId);
    });
    if (!item) return result;
    if (result?.webAuto || (continuePending && (item.status === "captcha" || item.status === "partial"))) {
      return finishFetch(item.id, result, item.url);
    }
    await applyResult(item.id, result, item.url);
    return result;
  }

  function kickAuto() {
    scheduleNext();
  }

  async function sendProduced(produced) {
    const cfg = await loadCfg();
    if (produced?.phone) await safeSend(cfg, produced.phone, { html: true });
    else if (produced?.message) await safeSend(cfg, produced.message);
  }

  async function notifyPromptReady(project, error) {
    const cfg = await loadCfg();
    if (!cfg.enabled || !cfg.chatId || !cfg.token) return;
    const product = project?.product || {};
    const title = product.title || project?.productId || "sản phẩm";
    await safeSend(cfg, buildPhoneMessage({
      headline: error ? "Tạo prompt lỗi" : "Prompt đã xong",
      title,
      price: error ? "" : (product.priceDisplay || product.price || ""),
      pageUrl: error ? "" : (product.pageUrl || ""),
      note: error ? String(error).slice(0, 200) : "",
    }), { html: true });
  }

  async function onAlarm(name) {
    if (name === ALARM) {
      ensureListenLoop();
      return state();
    }
    if (name === NEXT) {
      const cfg = await loadCfg();
      if (!cfg.enabled) return;
      if (!(await drainingFlag()) && !cfg.autoFetch) return;
      return stepQueue(await drainingFlag());
    }
  }

  return {
    warm,
    poll,
    ensureListenLoop,
    state,
    saveSettings,
    fetchOne,
    fetchNext: async () => {
      await clearHold();
      const result = await stepQueue(false);
      const snap = await state();
      return {
        ...snap,
        fetchStatus: result?.status || "",
        message: result?.message || result?.error || "",
        empty: !!result?.empty,
        ok: !result?.stopQueue && (!!result?.empty || result?.status === "OK" || result?.status === "PARTIAL" || result?.status === "duplicate"),
      };
    },
    beginDrain,
    produceOne: async (id) => {
      await clearHold();
      const item = (await loadQueue()).find((row) => row.id === id);
      if (!item?.productId) return { ok: false, error: "Chưa có sản phẩm để đưa Grok." };
      if (typeof onProduce !== "function") return { ok: false, error: "Chưa nối được pipeline." };
      if (!claimFetch()) return { ok: false, error: "Đang xử lý một sản phẩm khác." };
      try {
        const produced = await produceItem(item.id, item.productId, false);
        return { ...(await state()), ok: !!produced?.ok, message: produced?.message || "", error: produced?.error || "" };
      } catch (error) {
        return { ok: false, error: error.message || "Không đưa được Grok." };
      } finally {
        releaseFetch();
      }
    },
    removeItem,
    clearFinished,
    resetChat,
    deleteWebhookManual,
    confirmPendingPair,
    rejectPendingPair,
    regeneratePairCode,
    syncManualFetch,
    kickAuto,
    notifyPromptReady,
    onAlarm,
  };
}
