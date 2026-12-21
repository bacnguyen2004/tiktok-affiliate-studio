/**
 * Telegram inbox helpers. No chrome.* here so Node tests can import this file.
 * Bot API calls take the token as an argument and never put it in errors.
 */

const TIKTOK_URL_RE = /https?:\/\/(?:[\w-]+\.)?tiktok\.com\/[^\s<>"'()]+/gi;
const BLOCKING = new Set(["pending", "fetching", "producing", "captcha", "partial"]);

export function productIdFromUrl(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/(?:view\/)?product\/(\d{10,})/);
    if (m) return m[1];
    const q = u.searchParams.get("product_id") || u.searchParams.get("group_id");
    if (q && /^\d{10,}$/.test(q)) return q;
  } catch {
    /* ignore */
  }
  return "";
}

export function normalizeTikTokUrl(raw) {
  let s = String(raw || "").trim().replace(/[),.;!?]+$/g, "");
  if (/^\d{15,22}$/.test(s)) return `https://www.tiktok.com/view/product/${s}`;
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (!/(^|\.)tiktok\.com$/i.test(u.hostname) || u.username || u.password || u.port) return "";
    u.protocol = "https:";
    u.hash = "";
    return u.toString();
  } catch {
    return "";
  }
}

export function linkKey(url) {
  const id = productIdFromUrl(url);
  if (id) return `id:${id}`;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `url:${host}${path}`.toLowerCase();
  } catch {
    return `raw:${String(url || "").trim().toLowerCase()}`;
  }
}

export function extractTikTokLinks(text) {
  const found = [];
  const seen = new Set();
  const raw = String(text || "");
  const push = (url) => {
    const key = linkKey(url);
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ url, key, productId: productIdFromUrl(url) });
  };
  for (const match of raw.match(TIKTOK_URL_RE) || []) {
    const url = normalizeTikTokUrl(match);
    if (url) push(url);
  }
  for (const token of raw.split(/\s+/)) {
    const url = normalizeTikTokUrl(token);
    if (url) push(url);
  }
  return found;
}

export function commandOf(text) {
  const first = String(text || "").trim().split(/\s+/)[0].toLowerCase();
  if (!first.startsWith("/")) return "";
  return first.split("@")[0];
}

/**
 * @returns {"new"|"again"|"duplicate_queue"|"retry"}
 */
export function classifyIncoming(link, queue, knownProductIds) {
  const id = link?.productId || "";
  const known = knownProductIds || new Set();
  const matches = (queue || []).filter((item) => item.key === link.key || (id && item.productId === id));
  if (matches.some((item) => BLOCKING.has(item.status))) return "duplicate_queue";
  if (id && known.has(id)) return "again";
  if (!matches.length) return "new";
  if (matches.some((item) => item.status === "failed")) return "retry";
  const finished = matches.find((item) => item.status === "ready" || item.status === "duplicate" || item.status === "review");
  if (finished) {
    if (finished.productId && !known.has(finished.productId)) return "retry";
    return "duplicate_queue";
  }
  return "duplicate_queue";
}

export function tgEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function tgLink(url, label = "Mở sản phẩm") {
  const href = String(url || "").trim();
  if (!/^https?:\/\//i.test(href) || /[\s"<>]/.test(href)) return "";
  return `<a href="${href.replace(/&/g, "&amp;")}">${tgEscape(label)}</a>`;
}

export function helpText() {
  return [
    "<b>Affiliate Studio</b>",
    "Gửi link trên điện thoại. Laptop lấy sản phẩm, viết prompt và đưa Grok.",
    "",
    "<b>Khi Chrome và Studio đang mở</b>",
    "1. Xếp hàng link Shop",
    "2. Tự lấy sản phẩm ở tab TikTok phía sau",
    "3. Viết prompt + đưa Grok",
    "4. Gửi ảnh bìa, giá và link",
    "5. Video render xong thì gửi tay ở tab Video",
    "",
    "TikTok → Chia sẻ → chọn bot, hoặc dán vt.tiktok.com / view/product/…",
    "Sản phẩm đã có sẽ được lấy lại rồi tạo prompt mới.",
    "Captcha: giải tay trên laptop, rồi bấm Tiếp tục trong Studio.",
    "",
    "<b>Lệnh</b>",
    "Hàng đợi hoặc /status — hàng đợi và bước tiếp",
    "Hướng dẫn hoặc /help — hướng dẫn này",
  ].join("\n");
}

export function queueSummary(queue) {
  const rows = queue || [];
  const count = (status) => rows.filter((item) => item.status === status).length;
  const line = (label, status) => `${label}: <b>${count(status)}</b>`;
  return [
    line("Chờ lấy", "pending"),
    line("Đang lấy", "fetching"),
    line("Đang xử lý", "producing"),
    line("Xong", "ready"),
    line("Cần kiểm tra", "review"),
    line("Thiếu ảnh", "partial"),
    line("Captcha", "captcha"),
    line("Lỗi", "failed"),
    line("Trùng", "duplicate"),
  ].join("\n");
}

export function statusReport({ queue, hold, autoFetch, autoProduce, botUsername } = {}) {
  const rows = queue || [];
  const active = rows.find((row) => ["fetching", "producing"].includes(row.status));
  const waiting = rows.find((row) => row.status === "pending");
  const captcha = rows.find((row) => row.status === "captcha");
  const lines = [
    botUsername ? `<b>@${tgEscape(botUsername)}</b>` : "<b>Affiliate Studio</b>",
    "",
    queueSummary(rows),
  ];
  if (hold) lines.push("", `<b>Tạm dừng</b>`, tgEscape(hold), "Bấm Lấy tiếp hoặc Lấy hết trong Studio để chạy lại.");
  if (active) {
    lines.push(
      "",
      `<b>Đang làm</b>`,
      active.status === "producing" ? "Tạo prompt + Grok" : "Lấy sản phẩm",
      tgEscape(active.title || active.url || ""),
    );
  } else if (waiting) lines.push("", "<b>Tiếp theo sẽ lấy</b>", tgEscape(waiting.title || waiting.url || ""));
  if (captcha) lines.push("", "Có link cần giải captcha. Vào Hàng đợi → Mở captcha.");
  lines.push(
    "",
    `Tự lấy SP: ${autoFetch === false ? "tắt" : "bật"}`,
    `Prompt + Grok: ${autoProduce === false ? "tắt" : "bật"}`,
    "",
    "Link → lấy SP → prompt → Grok → gửi video thủ công.",
  );
  return lines.join("\n");
}

export function summarizeEnqueue(rows, pendingCount, { autoFetch = true, autoProduce = true } = {}) {
  const queued = (rows || []).filter((row) => row.action === "queued" || row.action === "retry" || row.action === "again").length;
  const again = (rows || []).filter((row) => row.action === "again").length;
  const dup = (rows || []).filter((row) => row.action === "duplicate_project" || row.action === "duplicate_queue").length;
  const full = (rows || []).filter((row) => row.action === "full").length;
  const lines = [];
  if (queued) lines.push(`<b>Đã xếp ${queued} link.</b>`);
  if (again) lines.push(`${again} sản phẩm đã có — sẽ lấy lại toàn bộ rồi tạo prompt mới.`);
  if (dup) lines.push(`Bỏ ${dup} link trùng (đang chờ hoặc đang chạy).`);
  if (full) {
    lines.push(`Hàng đợi đầy. Gửi lại ${full} link sau khi xử lý bớt:`);
    lines.push(rows.filter((row) => row.action === "full").map((row) => tgEscape(row.url)).join("\n"));
  }
  if (!queued && !dup && !full) lines.push("Không có link mới.");
  lines.push(`<b>Hàng đợi: ${pendingCount} chờ lấy.</b>`);
  if (queued) {
    if (autoFetch && autoProduce) lines.push("Tiếp theo (laptop mở Studio): lấy SP → prompt → đưa Grok → báo kết quả.");
    else if (autoFetch) lines.push("Tiếp theo: tự lấy sản phẩm. Tạo prompt đang tắt — bật «Prompt + Grok» trong Studio nếu cần.");
    else lines.push("Tự lấy đang tắt. Mở Studio → Hàng đợi → Lấy tiếp.");
  }
  return lines.join("\n");
}

export function fetchStatusNote(item, result, { willProduce = false } = {}) {
  const title = result?.product?.title || "";
  const id = result?.product?.productId || item?.productId || "";
  const price = result?.product?.priceDisplay || result?.product?.price || "";
  const sold = result?.product?.sold || "";
  const skuCount = result?.product?.skus?.length || 0;
  const url = item?.url || "";
  if (result?.status === "CAPTCHA_REQUIRED") {
    return [
      "<b>Đã bỏ qua sản phẩm gặp captcha</b>",
      tgEscape(item?.title || id),
      url ? tgLink(url, "Mở trang") : "",
      "Các link khác vẫn được xử lý theo hàng đợi.",
      "Ở Studio vào Hàng đợi → Mở captcha, giải tay rồi bấm Tiếp tục ở đúng sản phẩm.",
    ].filter(Boolean).join("\n");
  }
  if (result?.status === "OK") {
    const next = willProduce
      ? "Tiếp: viết prompt → đưa Grok → báo kết quả."
      : "Tạo prompt đang tắt. Bật «Prompt + Grok» hoặc mở Studio để tạo tay.";
    return buildPhoneMessage({
      headline: "Đã lấy sản phẩm",
      title,
      price,
      pageUrl: url,
      note: [sold, skuCount ? `${skuCount} phân loại` : "", id, next].filter(Boolean).join("\n"),
    });
  }
  if (result?.status === "PARTIAL") {
    return buildPhoneMessage({
      headline: "Lấy được một phần",
      title,
      pageUrl: url,
      note: "Ảnh còn mỏng. Vào Hàng đợi và bấm Thử lại hoặc chọn thêm ảnh.",
    });
  }
  return [
    "<b>Không lấy được sản phẩm</b>",
    url ? tgLink(url, "Mở trang") : "",
    tgEscape(result?.message || result?.error || ""),
  ].filter(Boolean).join("\n");
}

function pushTag(found, seen, raw) {
  let value = String(raw || "").trim();
  if (!value) return;
  if (!value.startsWith("#")) value = `#${value.replace(/^#+/, "")}`;
  if (!/^#[\p{L}\p{N}_]+$/u.test(value)) return;
  const key = value.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  found.push(value);
}

function tagSources(value, into) {
  if (Array.isArray(value)) {
    for (const item of value) tagSources(item, into);
    return;
  }
  if (value) into.push(String(value));
}

export function hashtagLine({ lists = [], text = "" } = {}) {
  const found = [];
  const seen = new Set();
  const sources = [];
  tagSources(lists, sources);
  for (const source of sources) {
    for (const part of source.split(/\s+/)) pushTag(found, seen, part);
  }
  const re = /#[\p{L}\p{N}_]+/gu;
  let match;
  while ((match = re.exec(String(text || "")))) pushTag(found, seen, match[0]);
  return found.slice(0, 8).join(" ");
}

export function captionForPhone(caption, hashtags) {
  const body = String(caption || "").trim().replace(/(?:\s*#[\p{L}\p{N}_]+){1,}\s*$/u, "").trim();
  const tags = hashtagLine({ lists: [hashtags], text: caption });
  if (!body) return tags;
  if (!tags) return body;
  return `${body}\n${tags}`;
}

/** Thẻ Telegram: tên, giá, link. Không kèm caption, hashtag hay giá từng phân loại. */
export function buildPhoneMessage({ headline, title, price, pageUrl, note } = {}) {
  const head = [];
  if (headline) head.push(`<b>${tgEscape(headline)}</b>`);
  const body = [];
  if (title) body.push(tgEscape(title));
  if (price) body.push(`<b>${tgEscape(price)}</b>`);
  const link = tgLink(pageUrl);
  if (link) body.push(link);
  if (note) body.push(tgEscape(note));
  const lines = head.length && body.length ? [...head, "", ...body] : [...head, ...body];
  return lines.join("\n").slice(0, 4000);
}

export function friendlyTelegramError(error) {
  const text = String(error?.message || error || "Telegram lỗi");
  if (error?.status === 401 || /unauthorized/i.test(text)) {
    return "Token không đúng. Mở @BotFather và copy lại token.";
  }
  if (error?.status === 409 || /conflict/i.test(text)) {
    return "Bot đang được máy khác gọi. Tắt bản kia rồi đợi vài giây.";
  }
  return text.slice(0, 180);
}

export async function telegramCall(token, method, body, timeoutMs = 20000) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    const err = new Error(data.description || `Telegram ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data.result;
}

async function telegramForm(token, method, form) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(120000),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    const err = new Error(data.description || `Telegram ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data.result;
}

export function getMe(token) {
  return telegramCall(token, "getMe", {});
}

export function deleteWebhook(token) {
  return telegramCall(token, "deleteWebhook", { drop_pending_updates: false });
}

export function getUpdates(token, offset, timeoutSec = 0) {
  const wait = Math.max(0, Math.min(25, Number(timeoutSec) || 0));
  const body = { timeout: wait, allowed_updates: ["message"] };
  if (offset) body.offset = offset;
  return telegramCall(token, "getUpdates", body, (wait + 10) * 1000);
}

const PHONE_KEYBOARD = {
  keyboard: [[{ text: "Hàng đợi" }, { text: "Hướng dẫn" }]],
  resize_keyboard: true,
  is_persistent: true,
};

export function sendText(token, chatId, text) {
  const value = String(text || "").slice(0, 4000);
  if (!value) return Promise.resolve(null);
  return telegramCall(token, "sendMessage", {
    chat_id: chatId,
    text: value,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: PHONE_KEYBOARD,
  });
}

export async function sendPhotoFromUrl(token, chatId, url, caption, { html = false } = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Ảnh bìa HTTP ${res.status}`);
  const blob = await res.blob();
  const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", blob, `cover.${ext}`);
  if (caption) {
    form.append("caption", String(caption).slice(0, 1024));
    if (html) form.append("parse_mode", "HTML");
  }
  return telegramForm(token, "sendPhoto", form);
}

export function sendVideoFile(token, chatId, file, caption, { html = false } = {}) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("video", file, file.name || "video.mp4");
  if (caption) {
    form.append("caption", String(caption).slice(0, 1024));
    if (html) form.append("parse_mode", "HTML");
  }
  form.append("supports_streaming", "true");
  return telegramForm(token, "sendVideo", form);
}

export async function resolveTikTokUrl(url) {
  if (productIdFromUrl(url)) return url;
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(10000) });
    const finalUrl = normalizeTikTokUrl(res.url);
    if (productIdFromUrl(finalUrl)) return finalUrl;
  } catch {
    /* keep the short link and open it in a tab */
  }
  return url;
}
