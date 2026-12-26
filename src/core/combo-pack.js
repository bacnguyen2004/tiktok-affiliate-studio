// Combo/pack/set quantity detection for the price line. Only report a quantity the listing states clearly.
const ITEM_UNITS = "cái|chiếc|tấm|hộp|chai|bình|gói|bịch|cuộn|khăn|lon|tuýp|miếng|đôi|cặp|món|quyển|cây|thanh|túi|lốc|thùng|bộ|set|combo";
const PACK_WORDS = "combo|set|bộ|lốc|thùng|pack|túi";
const WORDS = { một: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10, "mười hai": 12, "hai mươi": 20, "hai tư": 24 };
const WORD_ALT = Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|");
const NUM = "(?:\\d{1,3}|" + WORD_ALT + ")";
const L = "(?<!\\p{L})";
const R = "(?!\\p{L})";

function toNumber(raw) {
  const s = String(raw || "").toLowerCase().trim();
  if (/^\d+$/.test(s)) return Number(s);
  return WORDS[s] || 0;
}

function norm(text) {
  return String(text || "").toLowerCase().replace(/[×✕]/g, "x").replace(/\s+/g, " ").trim();
}

/** Scan one label. Returns { kind: "pack", count, label } | { kind: "single" } | { kind: "ambiguous" } | null. */
export function scanPackText(text) {
  const s = norm(text);
  if (!s) return null;
  const found = [];
  let single = /(?:^|[\s(\[,/|+-])(?:mua )?lẻ(?=$|[\s)\],/|+-])/u.test(s);
  const add = (count, label) => { if (count >= 1) found.push({ count, label }); };

  // "combo 2", "set 5", "bộ 5 khăn", "lốc 6", "combo 2 cái", "bộ 24 món"
  for (const m of s.matchAll(new RegExp(L + "(" + PACK_WORDS + ")\\s*(?:gồm\\s*)?(" + NUM + ")(?:\\s*(" + ITEM_UNITS + ")" + R + ")?" + "(?!\\d)(?!\\s*(?:cm|mm|inch|ml|kg|w|v)" + R + ")" , "giu"))) {
    add(toNumber(m[2]), [m[1], m[2], m[3]].filter(Boolean).join(" "));
  }
  // "cặp 2", "đôi 2"
  for (const m of s.matchAll(new RegExp(L + "(cặp|đôi)\\s*(\\d{1,2}|hai)" + "(?!\\d)(?!\\s*(?:cm|mm|inch|ml|kg|w|v)" + R + ")" + R, "giu"))) {
    const n = toNumber(m[2]);
    if (n === 2) add(2, m[1] + " 2");
  }
  // "2 cái", "5 khăn", "10 tấm", "hai chiếc"
  for (const m of s.matchAll(new RegExp("(?<![\\d.,])(?<!\\p{L})" + "(" + NUM + ")\\s*(" + ITEM_UNITS + ")" + "(?!\\d)(?!\\s*(?:cm|mm|inch|ml|kg|w|v)" + R + ")" + R, "giu"))) {
    const before = s.slice(Math.max(0, m.index - 12), m.index);
    if (new RegExp("(" + PACK_WORDS + "|cặp|đôi)\\s*$", "iu").test(before)) continue; // already counted above
    if (/(?:tặng|kèm|\+)\s*$/iu.test(before)) continue;
    add(toNumber(m[1]), m[1] + " " + m[2]);
  }
  // "x2", "x 3"
  for (const m of s.matchAll(/(?<![\p{L}\d])x\s*(\d{1,2})(?![\d\p{L}.,])/giu)) add(Number(m[1]), "x" + m[1]);
  // bare pair words: "cặp đèn lồng", "đôi tất"
  if (!found.length) {
    const pair = s.match(new RegExp(L + "(cặp|đôi)\\s+\\p{L}+", "iu"));
    if (pair && !/(?:một|1)\s+(?:cặp|đôi)/iu.test(s)) {
      if (!new RegExp(L + "(?:cặp|đôi)\\s*(?:\\d|" + WORD_ALT + ")", "iu").test(s)) add(2, pair[1]);
    }
  }
  // single-unit markers
  if (new RegExp("(?<![\\d.,])(?<!\\p{L})(?:1|một)\\s*(?:" + ITEM_UNITS + ")" + R, "iu").test(s)) single = true;

  // list of counts is ambiguous
  if (new RegExp(L + "(?:" + PACK_WORDS + "|cặp|đôi)\\s*\\d{1,3}(?:\\s*(?:" + ITEM_UNITS + ")" + R + ")?\\s*(?:,|/|\\||hoặc|hay|-)\\s*\\d", "iu").test(s)) return { kind: "ambiguous" };
  const packs = found.filter((f) => f.count >= 2);
  const ones = found.filter((f) => f.count === 1);
  if (ones.length) single = true;
  const counts = new Set(packs.map((f) => f.count));
  if (counts.size > 1) return { kind: "ambiguous" };
  if (counts.size === 1 && single) return { kind: "ambiguous" };
  if (counts.size === 1) {
    // Prefer the most descriptive label (with unit).
    const best = [...packs].sort((a, b) => b.label.split(" ").length - a.label.split(" ").length)[0];
    return { kind: "pack", count: best.count, label: best.label };
  }
  if (single) return { kind: "single" };
  return null;
}

function spokenLabel(hit) {
  let label = hit.label;
  if (/^(?:cặp|đôi)$/u.test(label)) return label + " 2 cái";
  if (/^x\d+$/u.test(label)) return "combo " + hit.count + " cái";
  // number words -> digits for a clear label
  label = label.replace(new RegExp(L + "(" + WORD_ALT + ")" + R, "giu"), (w) => String(WORDS[w.toLowerCase()] || w));
  if (/^\d+\s/u.test(label)) label = "combo " + label;
  return label;
}

/**
 * Verified pack for the item being sold.
 * Priority: selected SKU label; then (only if the SKU says nothing) an unambiguous title/description.
 */
export function detectPack(product, { skuName = "", skuIndex = null, usePagePrice = false } = {}) {
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  let selected = String(skuName || "").trim();
  if (!selected && skuIndex != null && skuIndex !== "" && skus[Number(skuIndex)]) selected = String(skus[Number(skuIndex)].name || "").trim();
  if (!selected && skus.length === 1) selected = String(skus[0].name || "").trim();
  if (selected) {
    const hit = scanPackText(selected);
    if (hit?.kind === "pack") return { ...hit, label: spokenLabel(hit), source: "sku" };
    if (hit) return null; // single or ambiguous SKU: never borrow a combo from the title
  }
  return packFromListing(product, skus, !!selected);
}

function skuQtyConflictsTitle(skus, titleCount) {
  for (const sku of skus) {
    const hit = scanPackText(sku?.name || "");
    if (hit?.kind === "pack" && hit.count !== titleCount) return true;
    if (hit?.kind === "single" || hit?.kind === "ambiguous") return true;
  }
  return false;
}

function packFromListing(product, skus, selectedColorOnly) {
  const title = scanPackText(product?.title || product?.name || "");
  if (title?.kind === "ambiguous") return null;
  if (title?.kind === "pack") {
    // Color-only SKUs (Đỏ / Vàng) keep the title combo. "1 cái" vs "Combo 2" without a pick stays unknown.
    if (!selectedColorOnly && skus.length > 1 && skuQtyConflictsTitle(skus, title.count)) return null;
    const desc = scanPackText(product?.descriptionRaw || product?.description || "");
    if (desc && (desc.kind !== "pack" || desc.count !== title.count)) return null;
    return { ...title, label: spokenLabel(title), source: "title" };
  }
  if (skus.length > 1 && !selectedColorOnly) return null;
  const desc = scanPackText(product?.descriptionRaw || product?.description || "");
  if (desc?.kind === "pack") return { ...desc, label: spokenLabel(desc), source: "description" };
  return null;
}

export function comboPriceInstruction(pack) {
  if (!pack) return "";
  const l = pack.label;
  const pair = /^(?:cặp|đôi)/u.test(l);
  const examples = pair
    ? "«cả " + l + " … thôi á», «nguyên " + l + " mà chỉ …»"
    : "«cả " + l + " … thôi á», «nguyên " + l + " …», «" + l + " mà chỉ …»";
  return "LƯU Ý SỐ LƯỢNG: giá này là của " + l + " (" + pack.count + " món), không phải giá 1 món. Khi nói giá, gắn số lượng này ngay vào câu giá bằng lời nói tự nhiên, ví dụ " + examples + "; đổi cách nói cho tự nhiên, không cần lặp đúng một cụm. Không nói giá như thể chỉ mua một món.";
}

const NUM_WORDS_MENTION = "hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười";
export function mentionsPack(text, pack) {
  if (!pack) return true;
  const s = norm(text);
  const n = pack.count;
  const word = Object.keys(WORDS).filter((k) => WORDS[k] === n).join("|") || "(?!)";
  const num = "(?:" + n + "|" + word + ")";
  if (new RegExp(L + "(?:combo|set|bộ|lốc|thùng|pack|cặp|đôi)\\s*" + num + R, "iu").test(s)) return true;
  if (new RegExp("(?<![\\d.,])" + num + "\\s*(?:" + ITEM_UNITS + ")" + R, "iu").test(s)) return true;
  if (n === 2 && new RegExp(L + "(?:cặp|đôi|cả hai|hai món)" + R, "iu").test(s)) return true;
  if (new RegExp(L + "(?:cả|nguyên|trọn)\\s*(?:bộ|combo|set|cặp|đôi)" + R, "iu").test(s)) return true;
  return false;
}

export function comboMissingNote(text, pack) {
  if (!pack || !String(text || "").trim() || mentionsPack(text, pack)) return "";
  return "Giá này là " + pack.label + " nhưng thoại chưa nhắc số lượng combo — thêm vào câu giá để khách khỏi tưởng đắt.";
}
