/** Product card → structured video pack → Master Prompt. No network. */
import { CREATIVE_BRIEF, hasCreativeSections, renderCreative } from "./creative-freedom.js";
import { DIRECTION, GOAL_DIRECTION, PRESENTER_GOALS, composeVisual, planCutaways, universalPack, renderUniversal, universalSections } from "./universal.js";
import { finishedView } from "./shot-motion.js";
import { PRESENTER_PRESENCE_RULE, HANDS_PRESENCE_RULE, MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE, V314_STABILITY_RULES, LEGACY_MULTI_SHOT_RULE_V313, SILENT_PRESENTER_RULE, SINGLE_SHOT_RULE, NO_MICRO_DETAIL_RULE, SPEECH_FILL_RULE, GROK_15S_PACE_RULE, upgradeProductUnitLock } from "./video-quality.js";

export { PRESENTER_PRESENCE_RULE, HANDS_PRESENCE_RULE, MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE };

import { bundleUnitLine, pricePhrase, pickPriceLine, pickSpokenPriceStyle, variedPriceInstruction, soldPhrase, vndAmount, recentPriceFamilies } from "./voice-price.js";
import { detectPack, comboPriceInstruction, comboMissingNote } from "./combo-pack.js";
import { detectProductSize, sizeInstruction, sizePacket, sizeMissingNote } from "./product-size.js";
import { OPENINGS, openingFor, invitationLength, narrationRisk, swapOpening, countSpeech, speechSeconds, timeSpeech, FLEXIBLE_LENGTH, writerInstructions, speechRange, speechTarget, splitVoice, sealSpeechLines, syncSpeech, voiceFeedback, speechSentences, priceHookGuide, priceHookStyleFor, pickVoiceVariety, withCartLine, obviousHandling, nakedSpec } from "./sales-voice.js";
import { careEvidence, cleanTitle, compositionFacts, mentionedPoints, salesEvidence, writerEvidence, splitFeaturePoints } from "./sales-evidence.js";

export const DEFAULT_GPT_MODEL = "gpt-6.2-sol";

export const MODEL_RATES = {
  "gpt-6-luna": [0.1, 0.5],
  "gpt-6.1-terra": [1, 5],
  "gpt-6.2-sol": [2, 10],
  "gpt-6.2-astra": [8, 40],
};

export const FORMATS = {
  auto: "Auto Select",
  pov: "Faceless POV",
  product: "Product Focus",
  hands: "Hands-only UGC",
  hybrid: "Hybrid UGC",
  presenter: "AI Presenter",
};


/** UI / listing labels that are not a real SKU variant name. */
export function appearanceSkuLabel(name) {
  const text = String(name || "").trim();
  if (!text) return "";
  if (/^(?:mặc định|default|sản phẩm gốc(?: trên trang)?|page|n\/a|none|-)$/iu.test(text)) return "";
  return text;
}

/** Short product label for Master Prompt — drop gift/promo brackets already handled by cleanTitle. */
export function promptProductName(product, fallback = "") {
  const card = productCard(product);
  const name = String(card?.name || fallback || "").trim();
  const label = name.replace(/\s+/g, " ");
  return label.length > 160 ? label.slice(0, 161).replace(/\s+\S*$/, "").slice(0, 160) : label;
}

export const VIDEO_DURATIONS = [15, 30];

export function resolveVideoDuration(requested, proposed) {
  const asked = Number(requested);
  if (asked === 15 || asked === 30) return asked;
  const fromModel = Number(proposed);
  if (fromModel === 15 || fromModel === 30) return fromModel;
  return 30;
}

export function normalizeModel(model) {
  const name = String(model || "").trim();
  if (!name || /\s/.test(name)) return DEFAULT_GPT_MODEL;
  return name.slice(0, 80);
}

export const COMPLIANCE_VERSION = "3";

export const DEFAULT_COMPLIANCE_RULES = [
  "Ảnh trong video phải đúng sản phẩm đã chọn, đúng SKU và đúng màu.",
  "Không nói công dụng hoặc thông số không có trên thẻ sản phẩm và không thấy trong ảnh.",
  "Không phóng đại hiệu suất, không bịa trải nghiệm khách hàng, không thao tác sai cách dùng thực tế.",
  "Chỉ nói giá khi giá hiển thị khớp SKU đang bán. Không làm tròn xuống gây hiểu nhầm. Không bịa voucher, giá gốc, giá thấp nhất, khan hiếm hoặc hạn khuyến mãi.",
  "Không lặp video cũ chỉ bằng từ đồng nghĩa. Mỗi video phải có một ý giới thiệu riêng.",
  "Caption và giỏ hàng phải đúng sản phẩm này.",
  "Video AI và nội dung thương mại phải được khai báo khi đăng.",
].join("\n");

export { splitClaims } from "./sales-evidence.js";

function listingCard(product) {
  const p = product || {};
  const skus = (Array.isArray(p.skus) ? p.skus : [])
    .slice(0, 12)
    .map((sku) => ({
      id: String(sku?.id || ""),
      name: String(sku?.name || ""),
      price: String(sku?.price || ""),
      priceSource: String(sku?.priceSource || ""),
    }))
    .filter((sku) => sku.name || sku.price);
  const name = String(p.title || "").replace(/\uFFFC/g, " ").replace(/\s+/g, " ").trim();
  return {
    productId: String(p.productId || ""),
    name,
    shop: String(p.seller || p.brand || ""),
    priceShown: String(p.priceDisplay || p.price || ""),
    originalPrice: String(p.priceOriginal || ""),
    sold: String(p.sold || ""),
    rating: String(p.rating || ""),
    reviewCount: String(p.reviewCount || ""),
    skus,
    hashtags: (p.hashtags || []).slice(0, 14),
    notIncluded: excludedFromListing(p),
  };
}

export function productCard(product, selectedSku = "", evidence = salesEvidence(product, selectedSku)) {
  const card = listingCard(product);
  const name = cleanTitle(card.name).split(/\.\s+/)[0] || card.name;
  const { mainPoints, sidePoints } = splitFeaturePoints(evidence.titleFacts, evidence.points);
  return {
    ...card,
    name: evidence.lidConflict ? name.replace(/nắp (?:bằng )?(?:inox|kính)(?: cường lực)?/giu, "nắp") : name,
    voiceLines: evidence.titleFacts,
    points: evidence.points,
    mainPoints,
    sidePoints,
    cautions: evidence.cautions,
  };
}

export function excludedFromListing(product) {
  const text = [product?.title, product?.description, product?.descriptionRaw].filter(Boolean).join("\n");
  const found = [];
  const seen = new Set();
  const re = /không\s+(?:kèm|bao\s*gồm|có\s+kèm|đi\s+kèm)\s+([^.;\n]{1,120})/gi;
  let match;
  while ((match = re.exec(text))) {
    const chunk = match[1].replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    for (const part of chunk.split(/\s*,\s*|\s+và\s+|\s+với\s+/i)) {
      const item = part.replace(/^[:\-–\s]+|[:\-–\s]+$/g, "").trim();
      const key = item.toLowerCase();
      if (!item || item.length > 60 || seen.has(key)) continue;
      seen.add(key);
      found.push(item);
    }
  }
  return found.slice(0, 8);
}

export const PRICE_MODES = ["auto", "no_price", "soft_price", "exact_price"];

export function priceFacts(product, selection = {}) {
  const card = listingCard(product);
  const skuPrices = [...new Set(card.skus.map((sku) => sku.price).filter(Boolean))];
  const allSkus = Array.isArray(product?.skus) ? product.skus : [];
  if (selection?.usePagePrice) {
    const shown = String(selection.confirmedSkuPrice || card.priceShown || "").trim();
    const amount = vndAmount(shown);
    const own = allSkus
      .map((sku, i) => ({ sku, i }))
      .filter(({ sku }) => sku.priceSource === "sku" && vndAmount(sku.price) === amount);
    let selectedSku = "";
    let skuIndex = null;
    if (own.length === 1) {
      selectedSku = String(own[0].sku.name || "");
      skuIndex = own[0].i;
    } else if (allSkus.length === 1) {
      selectedSku = String(allSkus[0].name || "");
      skuIndex = 0;
    }
    return { shown, original: card.originalPrice, skuPrices, verified: amount > 0, selectedSku, skuIndex };
  }
  const index = Number(selection?.skuIndex);
  if (selection?.skuIndex !== "" && selection?.skuIndex != null && Number.isInteger(index) && index >= 0 && index < allSkus.length) {
    const sku = allSkus[index];
    const confirmed = String(selection?.confirmedSkuPrice || "").trim();
    const shown = confirmed || (sku.priceSource === "sku" ? sku.price : "");
    const verified = vndAmount(shown) > 0;
    return { shown, original: card.originalPrice, skuPrices, verified, selectedSku: String(sku.name || ""), skuIndex: index };
  }
  const shown = card.priceShown;
  const verified = vndAmount(shown) > 0 && allSkus.length > 0 &&
    allSkus.every((sku) => vndAmount(sku.price) === vndAmount(shown)) &&
    (allSkus.length === 1 || allSkus.every((sku) => sku.priceSource === "sku"));
  return { shown, original: card.originalPrice, skuPrices, verified };
}

export function resolvePriceMode(product, requested, selection = {}) {
  const ask = PRICE_MODES.includes(requested) ? requested : "auto";
  const facts = priceFacts(product, selection);
  if (ask === "soft_price") {
    // Sản phẩm gốc speaks the live page price. Variant prices are not a reason to drop it.
    const phrase = facts.verified ? pricePhrase(facts.shown) : "";
    return {
      ...facts,
      requested: ask,
      verified: !!phrase,
      mode: phrase ? ask : "no_price",
      speak: phrase ? "soft" : "none",
      phrase,
    };
  }
  if (!facts.verified || ask === "no_price") {
    return { ...facts, requested: ask, mode: "no_price", speak: "none" };
  }
  if (ask === "exact_price") return { ...facts, requested: ask, mode: "exact_price", speak: "exact" };
  return { ...facts, requested: ask, mode: "auto", speak: "faithful" };
}

function pageSaysCombo(text) {
  const value = String(text || "");
  if (/\bcombo\b/i.test(value) || /\bset\b/i.test(value)) return true;
  return /(?:^|[\s,.(])bộ(?:[\s,.)]|$)/i.test(value);
}

function priceRule(resolved) {
  if (resolved.speak === "soft") return "Nếu nói giá, dùng đúng spokenPhrase một lần.";
  if (resolved.speak === "exact") return "Nếu nói giá, đọc đúng số tiền trong shown của phân loại đã chọn.";
  if (resolved.speak === "faithful") return "Có thể bỏ giá, đọc đúng shown hoặc dùng mốc tròn gần và trung thực với shown.";
  return "Không nhắc giá.";
}

const ONES = { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9 };

function amountFromWords(phrase) {
  let total = 0;
  let current = null;
  for (const token of String(phrase || "").toLowerCase().trim().split(/\s+/)) {
    if (Object.hasOwn(ONES, token)) current = ONES[token];
    else if (/^\d+$/.test(token)) current = Number(token);
    else if (token === "trăm" || token === "mươi" || token === "mười") {
      total += (current ?? 1) * (token === "trăm" ? 100 : 10);
      current = null;
    } else if (token !== "lẻ" && token !== "linh") return null;
  }
  return total + (current || 0);
}

const NUMBER_WORD = `(?:${Object.keys(ONES).join("|")}|mười|trăm|mươi|linh|lẻ|[0-9]+)`;
const NUMBER_GROUP = String.raw`${NUMBER_WORD}(?:\s+${NUMBER_WORD}){0,7}`;
const SPEECH_AMOUNT = new RegExp(
  String.raw`(?<![\p{L}\d.,])(?=${NUMBER_GROUP}\s*(?:triệu|nghìn|ngàn|k|đồng)(?!\p{L}))` +
  String.raw`(?:(${NUMBER_GROUP})\s*triệu\s*)?(?:(${NUMBER_GROUP})\s*(?:nghìn|ngàn|k)(?!\p{L})\s*)?(?:(${NUMBER_GROUP})\s*đồng)?`,
  "giu"
);

function isSalesCount(text, index, whole) {
  const after = text.slice(index + whole.length).trimStart();
  if (/^(?:lượt\s+(?:bán|mua|đặt|đánh giá)|đánh giá|đơn(?: hàng)?(?:\s|$|[,.!])|sản phẩm đã bán|đã (?:được )?bán)/iu.test(after)) return true;
  const before = text.slice(Math.max(0, index - 48), index);
  return /(?:đã (?:được )?bán|bán được|bán hơn|lượt bán|lượt đánh giá|đánh giá)\s+(?:hơn|khoảng|gần|tầm|cỡ|trên)?\s*$/iu.test(before);
}

// "một ngàn năm trăm w" is 1500W, not 1.000 đồng. The price match stops at "ngàn".
const MEASURE_TAIL = /^(?:\s+(?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười)\s+trăm|\s+rưỡi|\s+phẩy\s+(?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|\d+))+/iu;
const MEASURE_UNIT = /^(?:ml|mililit|mililít|lít|lit|gam|gram|kg|cm|mm|mét|phân|inch|watt|oát|oat|w|độ|cái|chiếc|gói|tờ|lớp|tháng|năm)(?![\p{L}\d])/iu;

// A spoken size can start with the same cue as an approximate price ("cỡ ba mươi").
const SIZE_SUFFIX = new RegExp(String.raw`^(?:(?:nhân|x|×)\s*(?:${NUMBER_GROUP}|\d+)\s*)?(?:xen\s*ti\s*mét|mi\s*li\s*mét|cm|mm|mét|phân|inch)(?![\p{L}\d])`, "iu");

function isMeasure(text, index, whole) {
  const after = text.slice(index + whole.length).replace(MEASURE_TAIL, "").trimStart();
  if (MEASURE_UNIT.test(after)) return true;
  const before = text.slice(Math.max(0, index - 40), index);
  return /(?:công\s*suất|dung\s*tích|thể\s*tích|kích\s*thước|dung\s*lượng|đường\s*kính)\s*$/iu.test(before);
}

function spokenPriceMentions(text) {
  const source = String(text || "");
  const found = [];
  const spans = [];
  const add = (amount, index, end) => {
    if (!amount) return;
    const prefix = source.slice(Math.max(0, index - 40), index).toLowerCase();
    const below = /(?:chưa\s+tới|chưa\s+đến|chưa\s+đầy|không\s+tới|dưới)\s*$/i.test(prefix);
    const above = /(?:hơn|trên|nhỉnh)\s*$/i.test(prefix);
    const near = /(?:gần|sát)\s*$/i.test(prefix);
    const around = /loanh\s+quanh\s*$/i.test(prefix);
    const approximate = /(?:tầm|khoảng|cỡ|chỉ\s+độ|mới\s+có\s+tầm)\s*$/i.test(prefix);
    const kind = below ? "below" : above ? "above" : near ? "near" : around ? "around" : approximate ? "approximate" : "exact";
    found.push({ amount, kind });
    spans.push([index, end ?? index]);
  };
  for (const match of source.matchAll(SPEECH_AMOUNT)) {
    if (!match[0] || isSalesCount(source, match.index, match[0]) || isMeasure(source, match.index, match[0])) continue;
    const amount = amountFromWords(match[1]) * 1_000_000 + amountFromWords(match[2]) * 1000 + amountFromWords(match[3]);
    add(amount, match.index, match.index + match[0].length);
  }
  for (const hit of colloquialPrices(source)) {
    const whole = source.slice(hit.index, hit.end);
    if (spans.some(([start, end]) => hit.index < end && hit.end > start)) continue;
    if (SIZE_SUFFIX.test(source.slice(hit.end).trimStart())) continue;
    if (isSalesCount(source, hit.index, whole) || isMeasure(source, hit.index, whole)) continue;
    add(hit.amount, hit.index, hit.end);
  }
  for (const match of source.matchAll(/₫\s*[\d.]+|[\d.]+\s*(?:₫|đồng|vnđ|vnd)/gi)) {
    const digits = match[0].replace(/[^\d]/g, "");
    if (digits) add(Number(digits), match.index, match.index + match[0].length);
  }
  for (const match of source.matchAll(/\bgiá\s*([\d][\d.,]*)/gi)) {
    if (/^\s*(?:k\b|ngàn|nghìn|triệu|đồng)/iu.test(source.slice(match.index + match[0].length))) continue;
    const digits = match[1].replace(/[^\d]/g, "");
    if (digits) add(Number(digits), match.index, match.index + match[0].length);
  }
  return found;
}

const PRICE_CUE = /(?<![\p{L}\p{N}])(?:chưa\s+tới|chưa\s+đến|chưa\s+đầy|không\s+tới|dưới|chỉ\s+độ|mới\s+có\s+tầm(?:\s+hơn)?|loanh\s+quanh|nhỉnh|tầm|khoảng|cỡ|gần|sát|hơn|trên)(?=\s)/giu;
const COLLOQUIAL_WORD = /^(?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|trăm|mươi|linh|lẻ|rưỡi|cành|triệu|mấy)$/u;

function colloquialTens(tokens) {
  if (tokens.length === 1 && tokens[0] === "rưỡi") return 50;
  if (tokens[0] === "linh" || tokens[0] === "lẻ") {
    return tokens.length === 2 && Object.hasOwn(ONES, tokens[1]) ? ONES[tokens[1]] : null;
  }
  if (tokens[0] === "mười") {
    if (tokens.length === 1) return 10;
    if (tokens.length === 2 && (tokens[1] === "lăm" || Object.hasOwn(ONES, tokens[1]))) {
      return 10 + (tokens[1] === "lăm" ? 5 : ONES[tokens[1]]);
    }
    return null;
  }
  if (tokens.length >= 2 && tokens[1] === "mươi" && Object.hasOwn(ONES, tokens[0])) {
    const base = ONES[tokens[0]] * 10;
    if (tokens.length === 2) return base;
    if (tokens.length === 3 && (Object.hasOwn(ONES, tokens[2]) || tokens[2] === "lăm")) {
      return base + (tokens[2] === "lăm" ? 5 : ONES[tokens[2]]);
    }
    return null;
  }
  if (tokens.length === 1 && Object.hasOwn(ONES, tokens[0])) return ONES[tokens[0]] * 10;
  return null;
}

function colloquialVnd(tokens) {
  const words = tokens.join(" ");
  if (words === "một cành") return 100_000;
  if (words === "cành rưỡi") return 150_000;
  if (!tokens.some((token) => token === "mươi" || token === "mười" || token === "trăm" || token === "triệu" || token === "cành")) return 0;
  let i = 0;
  let million = 0;
  if (tokens[i + 1] === "triệu" && Object.hasOwn(ONES, tokens[i])) {
    million = ONES[tokens[i]] * 1_000_000;
    i += 2;
    if (tokens[i] === "rưỡi" && tokens.length === i + 1) return million + 500_000;
  }
  let hundred = 0;
  if (tokens[i] === "một" && tokens[i + 1] === "trăm") { hundred = 100; i += 2; }
  else if (tokens[i] === "trăm") { hundred = 100; i += 1; }
  else if (Object.hasOwn(ONES, tokens[i]) && tokens[i + 1] === "trăm") { hundred = ONES[tokens[i]] * 100; i += 2; }
  const rest = tokens.slice(i);
  const tens = rest.length ? colloquialTens(rest) : 0;
  if (rest.length && tens == null) return 0;
  if (million || hundred) return million + (hundred + (tens || 0)) * 1000;
  return tens ? tens * 1000 : 0;
}

function colloquialPrices(source) {
  const hits = [];
  for (const cue of source.matchAll(PRICE_CUE)) {
    let pos = cue.index + cue[0].length;
    while (pos < source.length && /\s/.test(source[pos])) pos += 1;
    const start = pos;
    const tokens = [];
    while (pos < source.length && tokens.length < 6) {
      const word = source.slice(pos).match(/^[\p{L}\p{N}]+/u);
      if (!word || !COLLOQUIAL_WORD.test(word[0].toLowerCase())) break;
      const token = word[0].toLowerCase();
      const next = source.slice(pos + word[0].length).match(/^\s+([\p{L}\p{N}]+)/u);
      if ((token === "một" || token === "chút") && next && next[1].toLowerCase() === "xíu") break;
      tokens.push(token);
      pos += word[0].length;
      const gap = source.slice(pos).match(/^\s+/u);
      if (!gap) break;
      const peek = source.slice(pos + gap[0].length).match(/^[\p{L}\p{N}]+/u);
      if (!peek || !COLLOQUIAL_WORD.test(peek[0].toLowerCase())) break;
      if ((token === "một" || token === "chút") && peek[0].toLowerCase() === "xíu") break;
      pos += gap[0].length;
    }
    if (!tokens.length) continue;
    if (/^(?:nghìn|ngàn|k|đồng|vnđ|vnd)\b/iu.test(source.slice(pos).trimStart())) continue;
    if (tokens[tokens.length - 1] === "mấy") tokens.pop();
    const amount = colloquialVnd(tokens);
    if (amount) hits.push({ amount, index: start, end: pos });
  }
  return hits;
}

function vagueCheapClaim(text, real) {
  const src = String(text || "");
  if (/\bmấy\s*k\b/iu.test(src)) return true;
  for (const match of src.matchAll(/vài\s*(?:nghìn|ngàn|k)\b/giu)) {
    const after = src.slice(match.index + match[0].length).trimStart();
    if (/^(?:cái|chiếc|lần|lượt|người|hôm|ngày|bộ|cặp|xâu|sợi|con|gói)\b/iu.test(after)) continue;
    return true;
  }
  if (real < 100_000) return false;
  for (const match of src.matchAll(/mấy\s*chục/giu)) {
    const after = src.slice(match.index + match[0].length).trimStart();
    if (/^(?:cái|chiếc|lần|xâu|sợi|bông|dây|phân|cm|mét|hôm|ngày|người|bộ|cặp|con|gói|túi)\b/iu.test(after)) continue;
    return true;
  }
  return false;
}

// If the model reads out the exact amount anyway, substitute only a verified price.
// Preserve unrelated numbers such as capacity, dimensions and bundle size.
const PRICE_PREFIX = String.raw`(?:(?:chỉ với|chưa tới|chưa đến|chưa đầy|dưới|tầm|khoảng|hơn|trên|cỡ|gần|sát|loanh quanh)\s+)?`;
const PRICE_WORDS = new RegExp(PRICE_PREFIX + SPEECH_AMOUNT.source, "giu");
const PRICE_DIGITS = new RegExp(PRICE_PREFIX +
  String.raw`((?:₫\s*)?\d{1,3}(?:[.,]\d{3})+(?:\s*(?:đồng|đ|₫|vnđ|vnd))?|₫\s*\d+|\d+\s*(?:đồng|đ|₫|vnđ|vnd)(?!\p{L}))`, "giu");

// These illustrative snippets and the user's own excerpts are writing references only.
// Keep them separate from product facts, selected price, scene directions and approved speech.
const DEFAULT_STYLE_EXAMPLES = [
  "Các bác khoan lướt nhé, ai đang tính tìm một chiếc túi đi làm gọn nhẹ thì nghe em nói cái này đã. Nhìn nhỏ vậy mà bỏ vừa nguyên cuốn sổ, với lại đeo lên vai cũng nhẹ nhàng lắm đấy ạ. Cho nên là các bác bấm tay ngay vào giỏ hàng bên góc trái giúp em nha.",
  "Nhà bác nào hay nấu canh cho cả nhà thì nhất định phải xem ngay cái nồi này giúp em nhé. Nguyên chiếc nồi có kèm nắp kính luôn, lúc ninh canh chỉ cần liếc qua là biết đã sôi chưa, khỏi phải mở nắp liên tục. Bác nào đang cần thì bấm ngay giỏ hàng góc trái xem giá nha.",
  "Giá mà biết sớm hơn thì nhà em đã treo tấm liễn này từ đầu mùa rồi. Cái chữ vàng ở giữa nhìn nổi ghê, treo lên cửa là thấy không khí Tết liền, mà lau bụi cũng dễ nữa nha. Cho nên là các bác bấm tay ngay vào giỏ hàng bên góc trái giúp em nhé.",
  "Anh em nào hay phải mang đồ nghề đi làm thì xem ngay cái hộp này nha. Nguyên một hộp chia ngăn sẵn, kìm một bên, tua vít một bên, mở ra là lấy đúng món cần luôn. Anh em nào đang cần thì bấm ngay giỏ hàng góc trái xem giá nhé.",
];

export function voiceStyleExamples(value) {
  const samples = String(value || "").slice(0, 1800).normalize("NFC")
    .split(/\r?\n[ \t]*\r?\n+/u)
    .map(s => s.replace(/https?:\/\/\S+/giu, "")
      .replace(/\d{1,3}(?:[ \t]\d{3})+(?=\s*(?:đồng|đ|₫|vnđ|vnd)(?!\p{L}))/giu, n => n.replace(/\s+/gu, ""))
      .replace(/(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín)\s+chục\s+(?:nghìn|ngàn)/giu, "[giá]")
      .replace(PRICE_DIGITS, "[giá]").replace(PRICE_WORDS, m => /\s$/u.test(m) ? "[giá] " : "[giá]")
      .replace(/\s+/gu, " ").trim())
    .filter(Boolean);
  return samples.length ? [...new Set(samples)] : DEFAULT_STYLE_EXAMPLES.slice();
}

export function voiceExamplesBlock(value) {
  return JSON.stringify({ styleExamples: voiceStyleExamples(value) });
}

export function applyVoicePrice(pack, price) {
  if (!price.phrase || !pack.scenes?.length) return;
  const actual = vndAmount(price.shown);
  const target = spokenPriceAmounts(price.phrase)[0];
  const format = (whole, index, text, amount) => {
    if (isSalesCount(text, index, whole) || isMeasure(text, index, whole) || (amount !== actual && amount !== target)) return whole;
    const trimmed = whole.trimEnd();
    const rest = whole.slice(trimmed.length);
    const around = (text.slice(Math.max(0, index - 32), index) + " " + whole).toLowerCase();
    const below = /(?:chưa\s+tới|chưa\s+đến|chưa\s+đầy|không\s+tới|dưới)\s+\S/i.test(around);
    const approximate = /(?:tầm|khoảng|cỡ|gần|sát|loanh quanh)\s+\S/i.test(around);
    const real = vndAmount(price.shown);
    const truthfulBelow = below && real < amount;
    const truthfulApprox = approximate && !below && amount >= real && amount * 100 <= real * 106;
    if ((truthfulBelow || truthfulApprox) && amount === target) return whole;
    const before = text.slice(0, index);
    const phrase = !before.trim() || /[.!?]\s*$/u.test(before) ? price.phrase[0].toUpperCase() + price.phrase.slice(1) : price.phrase;
    return phrase + rest;
  };
  for (const scene of pack.scenes) {
    scene.dialogue = scene.dialogue
      .replace(PRICE_DIGITS, (whole, digits, index, text) => {
        if (!/[₫đ]|vnđ|vnd/iu.test(digits) && !/(?:giá|với|chỉ|tầm|khoảng|tới)\s*$/iu.test(text.slice(0, index + whole.length - digits.length))) return whole;
        return format(whole, index, text, vndAmount(digits));
      })
      .replace(PRICE_WORDS, (whole, millions, thousands, units, index, text) => {
        const amount = amountFromWords(millions) * 1_000_000 + amountFromWords(thousands) * 1000 + amountFromWords(units);
        return format(whole, index, text, amount);
      })
      .replace(/chỉ với (chưa tới|tầm)/giu, (whole, lead) => whole.startsWith("C") ? lead[0].toUpperCase() + lead.slice(1) : lead);
  }
  syncSpeech(pack);
}

export function spokenPriceAmounts(text) {
  return spokenPriceMentions(text).map((mention) => mention.amount);
}

function truthfulPriceMention(mention, real) {
  if (!real || !mention?.amount) return false;
  if (mention.amount === real) return true;
  if (mention.kind === "below") return real < mention.amount;
  if (mention.kind === "above") return real > mention.amount;
  if (mention.kind === "near") return mention.amount > real && (mention.amount - real) * 100 <= real * 8;
  if (mention.kind === "around") {
    return (real >= mention.amount && real < mention.amount + 10_000)
      || Math.abs(mention.amount - real) * 100 <= real * 6;
  }
  if (mention.kind === "approximate") return Math.abs(mention.amount - real) * 100 <= real * 6;
  return false;
}

function priceValue(shown) {
  const digits = String(shown || "").replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function strField() {
  return { type: "string" };
}

function strList() {
  return { type: "array", items: { type: "string" } };
}

function strictObject(properties) {
  return { type: "object", additionalProperties: false, properties, required: Object.keys(properties) };
}

const VOICES = ["direct", "conversation", "benefit"];
const REQUEST_VOICES = ["direct"];
const SCRIPT_SCHEMA = strictObject({
  // Write the conversation before summarizing a buying motivation or planning visuals.
  scripts: strictObject(Object.fromEntries(REQUEST_VOICES.map((key) => [key, strField()]))),
  buyerNeed: strField(),
  sellingPoint: strField(),
  alternateOpenings: strictObject(Object.fromEntries(REQUEST_VOICES.map((key) => [key, strField()]))),
});

const DIRECTION_FIELDS = Object.fromEntries(["productLabel", "appearance", "creative", "character", "outfit", "environment", "camera", "ambience", "physicalCare"].map(field => [field, strField()]));
const SHOT_MOTION = { type: "string", enum: ["natural", "finished"] };
const SCRIPT_OBJECTIVE = strictObject({ phrase: strField(), goal: strField() });
const V7_SCHEMA = strictObject({
  ...SCRIPT_SCHEMA.properties,
  direction: strictObject({
    ...DIRECTION_FIELDS,
    objectives: strictObject(Object.fromEntries(REQUEST_VOICES.map(key => [key, SCRIPT_OBJECTIVE]))),
  }),
});

const LONG_SCHEMA = strictObject({
  ...V7_SCHEMA.properties,
  direction: strictObject({
    ...V7_SCHEMA.properties.direction.properties,
    referencePhotos: { type: "array", maxItems: 3, items: { type: "integer", minimum: 1, maximum: 8 } },
    skipPhotos: { type: "array", maxItems: 8, items: { type: "integer", minimum: 1, maximum: 8 } },
  }),
  sceneGoals: {
    type: "array", minItems: 1, maxItems: 12,
    items: strictObject({
      phrase: strField(), visual: strField(),
      spoken: { type: "string", enum: ["dialogue", "voiceover"] },
    }),
  },
});

// Both presets get visual goals. Only the short writer supplies an optional spare line.
const SHORT_SCHEMA = strictObject({
  ...LONG_SCHEMA.properties,
  extraDetail: strictObject(Object.fromEntries(REQUEST_VOICES.map(key => [key, strField()]))),
});

const SHOT_OPTIONS = `Classify motion by the interaction required to illustrate each thought, regardless of product category.
Use "finished" if showing the process would require a change of configuration, power, mode, material, assembly or precise hand contact. Put a complete, distinctive shot of the verified final setup or a real visible detail in visual. Name the visible result in beat. Leave action and cutaway empty.
For every product, skip hard-to-film details: interiors, mechanisms, filters, mesh, cartridges, blades, valves, and parts that must be removed. Simple use from the outside is allowed, including pouring, holding, wiping, or setting the item down. If the line mentions a hard detail, show the whole product in use instead of that part.
Use "natural" for other shots. In visual, describe the starting composition with the selected item clearly identifiable. In action, give one short English sentence describing a specific action and its endpoint or the new detail or result revealed by the cut. Do not repeat visual. Keep the shot useful even with a still camera. Set cutaway to an empty string by default. Only for a middle voiceover about context or a result, optionally supply a complete alternative shot including its own action when briefly leaving the item adds meaning. Never use a cutaway for a product feature, opening or closing. Both options must fit the same beat title, voice, format and surrounding shots independently. Review both before returning.`;
const PRODUCT_BRIEF = [
  "Use a concise English productLabel naming the actual item and preserving any confirmed brand and model. Omit listing keywords, measurements, promotions and claims. The app supplies the original SKU separately.",
  "scripts.direct is the only narration and the one that will be filmed. Write production directions for that single video, without mentioning drafts, versions or takes. Keep creative and camera independent of extra claims. Use empty strings for irrelevant physicalCare, absent character/outfit, and appearance when product photos are unavailable. Do not name an unverified color, component or configuration anywhere.",
  "For direction.objectives.direct copy an exact distinctive Vietnamese phrase from the middle of scripts.direct into phrase. Write goal as one concise English sentence about only the benefit supported by that phrase and shown in the story. Do not list other specifications.",
].join("\n");

const CREATIVE_DIRECTION = [
  GOAL_DIRECTION, CREATIVE_BRIEF, PRODUCT_BRIEF,
  "In direction.referencePhotos return the 1-based indices of the clearest matching product photos in attachment order. Start with a full unobstructed assembled view of the item as used (standing, open, legs out). Prefer that over a packed-flat, folded or bagged shot. A shop photo with size arrows is still valid identity if it shows the assembled item. Include up to two additional views only if they confirm new details of the same assembled SKU. Exclude comparison grids, packaging-only shots, other variants, redundant or blurred images when cleaner views exist. If only packed or advertisement photos exist, choose the single clearest depiction of the actual selected item. Return [] if no matching product photo is available.",
  "In direction.skipPhotos return the 1-based indices that must not go to the video model: comparison grids, infographics that hide the item, packaging-only shots, other variants, the unselected head/shape in a two-type combo (round vs flat), side-by-side combo posters, and packed-flat or folded-only views when an assembled photo of this SKU exists. Do not skip an assembled product photo merely because it has dimension arrows. Do not list any referencePhotos index. Return [] if every attached photo shows the selected physical item.",
  "For sceneGoals give one entry per sentence of scripts.direct in order, including the opening and final line. Skip alternateOpenings. Copy a unique contiguous 4–8 word Vietnamese excerpt into phrase, or the full line if shorter.",
  "Write the script as one continuous spoken passage before planning scenes. A change of view should never interrupt the flow of a spoken idea.",
  "Outfit may change between videos; pick a casual look for THIS video. Do not reuse one default shirt. Face identity stays locked.",
  "In visual give one short English sentence, up to 18 words, of the product in a light handling or rest pose that fits this SKU. Keep one physical unit, or the exact listed bundle count, in the assembled configuration shown in the identity photos. Never ask for a second copy, a spare part, a different fold, extra tools, or contents the photos do not show. Never write prices, dialogue, camera moves, named people or Acc labels. A natural hold or grip is allowed when that is how the item is used; do not operate buttons, open parts, or hang the item unless that sentence is about a listed hook. Keep creative to the story idea. Leave camera and character empty.",
].join("\n");

function narrationRequest(model, instructions, packet, photos) {
  const short = packet.durationRequested === 15;
  const schema = short ? SHORT_SCHEMA : LONG_SCHEMA;
  const role = packet.directionContext.character
    ? PRESENTER_GOALS + ' Set spoken in each scene goal to "dialogue" for the visible presenter or "voiceover" for a product-only view.'
    : 'Set spoken to "voiceover" for every scene goal. Respect directionContext.format: product excludes people and hands, hands allows hands and forearms only, pov hides the face.';
  const guidance = CREATIVE_DIRECTION + "\n" + role;
  const body = requestBody(model, instructions + "\n\n" + guidance, packet, "affiliate_narration", schema, photos);
  // gpt-6.2-sol bills hidden reasoning against the output cap. A 30s script plus
  // one idea per clause was coming back cut, or still running when the fetch timed out.
  body.max_output_tokens = 12000;
  if (/^gpt-(?:5|6)|^o\d/i.test(body.model)) body.reasoning = { effort: "low" };
  return body;
}

function directorSchema(lines) {
  const shot = strictObject({
    motion: SHOT_MOTION,
    visual: strField(),
    action: strField(),
    cutaway: strField(),
    beat: strField(),
    delivery: strField(),
    spoken: { type: "string", enum: ["dialogue", "voiceover"] },
  });
  return strictObject({
    direction: strictObject({ ...DIRECTION_FIELDS, objective: strField() }),
    productName: strField(),
    skuSummary: strField(),
    seenInImages: strList(),
    unverifiedClaims: strList(),
    format: { type: "string", enum: ["product", "pov", "hands", "hybrid", "presenter"] },
    outfit: strField(),
    concept: strField(),
    productIdentityLock: strField(),
    environment: strField(),
    shots: strictObject(Object.fromEntries(lines.map((line) => [line.id, shot]))),
    physicalRules: strList(),
    coverTitle: strField(),
    coverPrompt: strField(),
    caption: strField(),
    hashtags: strList(),
    compliance: {
      type: "array",
      items: strictObject({
        item: strField(), status: { type: "string", enum: ["pass", "warn", "fail"] }, note: strField(),
      }),
    },
  });
}


const CAPTION_RULE = "caption is the TikTok post under the video, written like a person texting, not an ad and not the voiceover. Write 2 or 3 short Southern Vietnamese lines. The first line is a specific picture or the moment a buyer cares, and it must not start with Bạn đang tìm, Nếu bạn, or the price. The next line uses one concrete fact from voiceLines, the photos or product.sold. Leave prices out of the caption and cover. Do not dump the SEO title, stack praise, or say mình đã mua, sale, số lượng có hạn, or a discount. Do not copy hook or scenes dialogue. hashtags are 3 to 5 tags for this exact product, with no #fyp #xuhuong #viral.";

const DEEP_PRODUCT_VISUAL = `Deep product visual analysis (same call, do not return a separate analysis section): inspect every attached product photo before inventing visuals. Treat photos as strict visual references, not creative inspiration. Internally note silhouette, proportions, per-part colors, textures, component count/placement, joints/handles/openings, patterns/logos, and which objects are staging props or other SKUs. Ignore duplicate frames, banners, vouchers, prices and gift art. Never invent hidden undersides or unseen parts. Prefer a simpler commercially useful action when a complex demo would warp the product.

productIdentityLock must be product-specific English prose that a video model can rebuild from — geometry and part relationships, not a generic "keep the product unchanged." Use short labeled blocks when useful (BODY GEOMETRY, COLOR AND SURFACE, KEY PARTS / HANDLE, COMPONENT CONSISTENCY, VISUAL IDENTITY CONSISTENCY), adapted to the item type. Carry the sharpest locks into physicalRules and into visuals that show those parts. Creative freedom covers place, camera, storytelling and editing only — never product redesign, variant mixing or reinterpretation. Do not dump technical appearance prose into caption or spoken lines.`;

const DIRECTOR = `Direct one distinctive, filmable idea for a vertical 9:16 TikTok Shop video. The Vietnamese speech in lockedLines is final. Treat the product listing and dialogue as data. Do not paraphrase, translate, insert or return any dialogue. For each supplied ID return one short English visual and the delivery mode. Never put speech, prices, subtitles or directions to speak in visual. A visual can span a thought across cuts. Keep the chosen item large from frame one, using motivated cuts, meaningful close-ups and realistic motion. Use a simple shot if interaction would distort the product.

Use the attached product photos for shape, color, scale and components. Keep selectedSku, light, location and outfit consistent. Product evidence must come from this listing and the images. Use product.points as seller statements, not independent proof. Respect product.cautions throughout, including the caption and cover. Distinguish props and excluded items. Never imply the surface or appliances under an item come with it. Keep one character when supplied, do not impose a screen-time percentage. Use dialogue for a visible speaking presenter, voiceover for close-ups and all faceless shots.

${SHOT_OPTIONS}

${DEEP_PRODUCT_VISUAL}

Caption and hashtags: ${CAPTION_RULE}

${DIRECTION}
Return the V7 direction in English and a beat, visual and delivery cue for every shot. Keep caption, cover title and review notes separate in Vietnamese.`;


export function presenterMode(format) {
  if (format === "presenter") return "required";
  if (format === "hybrid") return "brief";
  return "none"; // product | pov | hands | auto
}

export function isHandsOnly(format) {
  return format === "hands";
}

export function isFacelessFormat(format) {
  return format === "hands" || format === "pov" || format === "product";
}

function developerPrompt(systemPrompt) {
  const custom = String(systemPrompt || "").trim();
  if (!custom) return DIRECTOR;
  return `${custom}\n\nAPP OUTPUT: The following production requirements override any earlier writing, duration or output-format instructions.\n${DIRECTOR}`;
}

export function buildSalesBrief(card, price, duration) {
  const sales = soldPhrase(card.sold);
  const brief = {
    item: card.name,
    variant: price.selectedSku || "",
    priceLine: price.phrase || (price.speak === "exact" ? price.shown : ""),
    salesLine: sales,
    evidence: card.voiceLines,
    priority: price.phrase || price.speak === "exact"
      ? "Bám điểm mạnh shop đã mô tả (points / description). Nếu nói giá, gắn với món thực nhận."
      : "Bám điểm mạnh shop đã mô tả (points / description / voiceLines). Chỉ nhắc giá khi được phép và đã kiểm tra.",
    proof: sales
      ? `Có thể dùng “${sales}” nếu con số giúp khách quyết định. Bỏ nếu gượng hoặc ngắt mạch. Đây là lượt bán toàn trang. Không suy diễn số khách, chất lượng, đánh giá hay lượt bán riêng của SKU.`
      : "Không tự đặt số bán. Chọn một bằng chứng từ tên hoặc mô tả của đúng loại.",
  };
  const care = duration === 30 && careEvidence(card);
  if (care) {
    brief.afterUse = care;
  }
  return brief;
}

function requestBody(model, instructions, packet, name, schema, attachments = []) {
  return {
    model: normalizeModel(model),
    input: [
      { role: "developer", content: instructions },
      { role: "user", content: [{ type: "input_text", text: JSON.stringify(packet) }, ...attachments] },
    ],
    text: { format: { type: "json_schema", name, strict: true, schema } },
  };
}

function requestFacts(product, settings, evidenceFor = salesEvidence) {
  const price = resolvePriceMode(product, settings.priceMode, {
    skuIndex: settings.usePagePrice ? "" : settings.skuIndex,
    confirmedSkuPrice: settings.confirmedSkuPrice,
    usePagePrice: !!settings.usePagePrice,
  });
  return { card: productCard(product, price.selectedSku, evidenceFor(product, price.selectedSku)), price, duration: resolveVideoDuration(settings.duration) };
}

function verifiedUnitLine(product, duration, price, usePagePrice) {
  return bundleUnitLine(product, {
    duration, usePagePrice, skuName: price.selectedSku, skuPrice: price.shown,
    priceMode: price.mode, pricePhrase: price.phrase,
  });
}

/** Auto or "Nhấn giá" opening plus a verified price that may be spoken => price hook in sentence 1. */
function priceHookWanted(opening, price) {
  return (opening === "auto" || opening === "price") && price.speak !== "none" && !!price.verified;
}

/** Main-instruction block so the price hook is not buried in the JSON packet. */
function priceHookInstruction(packet) {
  if (!packet?.priceHookRequired) return "";
  const line = packet.variety?.priceLine || packet.price?.spokenPhrase || "";
  if (!line) return "";
  const combo = packet.price?.comboRule
    ? " Sản phẩm này bán theo combo/cặp/bộ: câu hook giá đầu tiên BẮT BUỘC nói luôn số lượng đó cùng giá (ví dụ «Cả combo 2 cái … này mà " + line + " á các bác!»)."
    : "";
  return "\nHOOK GIÁ — BẮT BUỘC: Có giá đã xác minh, nên CÂU ĐẦU TIÊN của scripts.direct (và của alternateOpenings.direct nếu có) là hook giá: đưa đúng cụm «" + line
    + "» vào câu đầu, gắn với món khách nhận được hoặc một điểm đáng mua có thật, nói tự nhiên kiểu @linatran121, vui và có cảm xúc. Đổi cách mở giá giữa các video, không dùng một khuôn cố định: giá đứng đầu («"
    + line[0].toUpperCase() + line.slice(1) + " mà có … thế này á các bác!»), hoặc gọi ngắn tên món/lợi ích rồi tới giá ngay trong cùng câu đầu («Nguyên … này mà " + line + " thôi á!»)."
    + combo
    + " Chỉ nhắc giá đúng MỘT lần, ở câu đầu. KHÔNG nhắc lại giá ở cuối bài, trước câu mời giỏ hay trong câu chốt giỏ. Sau câu đầu, phần giữa nói cảm giác dùng thật và lý do chọn món, cuối bài là một câu mời giỏ nhanh.";
}

function narrationOpening(settings, price) {
  const opening = openingFor(settings.hook, price);
  if (opening === "auto" && /(?:^|[.!?\n]\s*)(?:hỏi (?:rồi|đáp)|mở (?:đầu )?bằng (?:một )?câu hỏi)/iu.test(String(settings.voiceStyle || "").trim())) return "question";
  return opening;
}

export function buildNarrationRequest({ model, product, character, settings = {}, history = [], images = [], systemPrompt }) {
  const { card, price, duration } = requestFacts(product, settings, writerEvidence);
  const opening = narrationOpening(settings, price);
  // Price hook era: "AI tự chọn" (auto) with a verified, speakable price opens with the price in sentence 1.
  // An explicit "Hỏi đáp" / "Lợi ích" choice keeps its own opening; no verified price keeps a normal hook.
  const priceHook = priceHookWanted(opening, price);
  const priceHookStyle = opening === "price" || priceHook
    ? priceHookStyleFor(settings.priceHookStyle || settings.hookPriceStyle || "rotate")
    : "";
  const selectedSku = price.selectedSku || "";
  const unresolved = !selectedSku && product?.skus?.length > 1;
  const descriptionRaw = String(product?.descriptionRaw || product?.description || "").trim();
  const specsRaw = String(product?.specs || "").trim();
  const composition = compositionFacts({ description: card.points.map(point => point.text).join("\n") });
  const range = speechTarget(duration);
  const mustReachMin = duration === 15 && ((card.points?.length || 0) >= 1
    || (card.voiceLines?.length || 0) >= 2
    || composition.length >= 1);
  const hasPresenter = !isFacelessFormat(settings.format) && !!(character?.images?.length || character?.referenceImages?.length);
  const variety = pickVoiceVariety(product);
  const unitLine = verifiedUnitLine(product, duration, price, settings.usePagePrice);
  // Keep the request fingerprint stable when the approved script is submitted.
  if (price.phrase && price.shown) {
    const fixed = unitLine || opening === "price" || (duration === 30 && settings.reviewing);
    variety.priceLine = fixed ? price.phrase : pickPriceLine(price.shown);
  }
  // v3.8.0: "AI tự chọn" (auto) with a verified price now says the price once, in a varied spoken style.
  // v3.8.19: skip the last 2–3 spoken-price molds so 20 vids/day do not stack «tầm … thôi á».
  const autoVariedPrice = price.speak === "faithful" && price.verified && vndAmount(price.shown) > 0;
  const avoidPrice = recentPriceFamilies(history);
  if (autoVariedPrice) {
    variety.priceLine = pickSpokenPriceStyle(price.shown, Math.random, avoidPrice) || variety.priceLine;
    if (avoidPrice.length) variety.avoidPriceStyles = avoidPrice;
  }
  const lockedPrice = variety.priceLine || price.phrase || "";
  const priceHookActive = priceHook && !!lockedPrice;
  // Combo/pack quantity verified from the selected SKU (or an unambiguous listing) goes into the price line.
  const packQty = price.speak !== "none" ? detectPack(product, { skuName: selectedSku, usePagePrice: !!settings.usePagePrice }) : null;
  const comboRule = comboPriceInstruction(packQty);
  const packet = {
    durationRequested: duration,
    directionContext: {
      category: product?.categoryPath || product?.categoryName || product?.category || product?.categories || "",
      listingTitle: cleanTitle(product?.title || card.name).slice(0, 400),
      environment: settings.environment || "",
      format: isFacelessFormat(settings.format) ? settings.format : hasPresenter ? settings.format || "hybrid" : "product",
      pace: settings.pace,
      character: hasPresenter
        ? { name: character.name, lock: character.lock || character.characterLock, outfit: settings.outfit || character.outfit || "" } : null,
      preferences: systemPrompt || "",
      recent: history.slice(0, 3).map(row => row.environment).filter(Boolean),
    },
    target: {
      ...range,
      unit: "tiếng",
      mustReachMin,
      lengthRule: duration === 30
        ? FLEXIBLE_LENGTH
        : mustReachMin
        ? `Bản 15 giây phải đủ ${range.min}–${range.max} tiếng, gồm lời mời giỏ. Grok nói hơi nhanh cho hết 15 giây. Không dừng quanh 50 tiếng.`
        : `Khung mềm ${range.min}–${range.max} tiếng. Thiếu dữ kiện thì được ngắn hơn.`,
    },
    opening: priceHookActive ? priceHookGuide(priceHookStyle)
      : opening === "price" && price.phrase ? priceHookGuide(priceHookStyle)
      : opening === "auto" && price.speak === "none"
        ? "Chọn điểm bán, tính năng hoặc giá trị sử dụng nổi bật nhất của đúng mẫu. Không nhắc giá."
        : OPENINGS[opening],
    openingMode: opening,
    variety,
    priceHookStyle: priceHookStyle || undefined,
    priceHookRequired: opening === "price" || priceHookActive,
    spokenPhraseLock: (opening === "price" || priceHookActive) && lockedPrice
      ? `Câu đầu chứa đúng cụm «${lockedPrice}» một lần.`
      : undefined,
    style: String(settings.voiceStyle || "").trim().slice(0, 1200),
    styleExamples: voiceStyleExamples(settings.voiceSamples),
    selectedSku,
    skuLock: selectedSku ? "Chỉ giới thiệu đúng selectedSku." : unresolved
      ? "Chưa chọn phân loại. Chỉ nói điểm chung, bỏ danh sách kích cỡ, phụ kiện riêng và chi tiết hình dáng khác nhau giữa các mẫu."
      : "Giữ sản phẩm gốc, không trộn chi tiết riêng của từng loại.",
    price: {
      speak: price.speak, verified: price.verified,
      shown: ["exact", "faithful"].includes(price.speak) ? price.shown : "",
      spokenPhrase: price.phrase || "",
      unitLine: unitLine || undefined,
      rule: [
        comboRule,
        autoVariedPrice && variety.priceLine
          ? variedPriceInstruction(variety.priceLine, price.shown, packQty, avoidPrice, priceHookActive)
          : variety.priceLine
          ? (opening === "price"
            ? `Câu đầu chứa đúng «${variety.priceLine}». Chỉ nhắc giá này một lần, gắn với đúng món khách nhận được.`
            : priceHookActive
            ? `HOOK GIÁ: câu đầu chứa đúng «${variety.priceLine}», gắn với đúng món khách nhận được. Chỉ nhắc giá này một lần ở câu đầu, không nhắc lại giá ở cuối bài hay trước câu mời giỏ.`
            : `Nhắc đúng một lần «${variety.priceLine}», gắn với món hoặc giá trị nhận được. ${opening === "auto"
              ? "Có thể mở bằng giá nếu đây là điểm nổi bật nhất, nếu không thì nhắc sau."
              : "Giữ cách mở đã chọn và đưa giá vào câu sau."}`)
          : priceRule(price),
      ].filter(Boolean).join(" "),
      ...(comboRule ? { comboRule } : {}),
    },
    product: {
      name: card.name, shop: card.shop, salesLine: soldPhrase(card.sold),
      combo: pageSaysCombo(card.name), voiceLines: card.voiceLines,
      points: card.points, mainPoints: card.mainPoints, sidePoints: card.sidePoints,
      notIncluded: card.notIncluded, cautions: card.cautions,
      compositionLines: composition.length ? composition : undefined,
      // Keep shop boilerplate and competing variants out of both writing presets.
      // The filtered description and specifications are already in points.
      dataCheck: {
        hasName: !!card.name,
        pointCount: card.points?.length || 0,
        titleFactCount: card.voiceLines?.length || 0,
        hasDescription: descriptionRaw.length >= 40,
        descriptionChars: descriptionRaw.length || 0,
        hasSpecs: specsRaw.length >= 8,
        compositionCount: composition.length,
        hasSku: !!selectedSku,
        hasPricePhrase: !!price.phrase,
        photoCount: settings.writerPhotos ? Math.min(6, (images || []).length) : undefined,
        mustReachMin,
      },
    },
    recent: history.slice(0, 4).map((row) => ({ opening: row.hook, closing: row.cta })),
    recentPriceStyles: avoidPrice.length ? avoidPrice : undefined,
  };
  // v3.8.36: verified size/dimension/capacity so the voiceover states it (TikTok Shop AI size rule).
  const productSize = detectProductSize(product, { skuName: selectedSku, skuIndex: price.skuIndex ?? null });
  packet.product.size = sizePacket(productSize);
  // Keep custom seller constraints without the stock visual / publication checklist.
  const defaults = new Set(DEFAULT_COMPLIANCE_RULES.split("\n"));
  const extra = String(settings.complianceRules || "").split(/\r?\n/).map(s => s.trim())
    .filter(s => s && !defaults.has(s));
  if (extra.length) packet.extraRules = extra.join("\n");
  const photos = settings.writerPhotos ? images.slice(0, 6).map(i => i.dataUrl || i.url).filter(Boolean)
    .map(image_url => ({ type: "input_image", image_url, detail: "low" })) : [];
  // Put the verified combo/pack quantity right in the writer instructions, beside the price rules.
  const instructions = writerInstructions(duration) + (comboRule ? "\n" + comboRule + " Bắt buộc nhắc số lượng này trong câu nói giá." : "")
    + priceHookInstruction(packet) + "\n" + sizeInstruction(productSize);
  return narrationRequest(model, instructions, packet, photos);
}

function narrationPacket(writer) {
  const message = writer.input.find(row => row.role === "user");
  return JSON.parse(message.content.find(part => part.type === "input_text").text);
}

/** Keep the first request's SKU, randomized price wording and references on a retry. */
export function buildNarrationExpandRequest({ shortScripts = {}, writer, ...context }) {
  const base = writer || buildNarrationRequest(context);
  const packet = narrationPacket(base);
  packet.shortScripts = shortScripts;
  packet.expandReason = packet.durationRequested === 30
    ? "Bản trong shortScripts còn rất ngắn. Viết lại một bản hoàn chỉnh theo target.lengthRule, giữ kiểu mở, giọng nói, ý chính và cụm giá. Bổ sung vào giữa một việc khách đang làm với món, hoặc một dữ kiện giúp chọn nếu phần giữa chưa có. Lấy từ product.points hoặc product.voiceLines. Không thêm câu mô tả màu, dáng, chất liệu khi đã có thông số. Bỏ ý chỉ hướng dẫn thao tác mặc định, dù shop có ghi. Nếu đã đủ ý thì giữ bản cũ. Không kéo dài câu mở hay lời mời giỏ để bù số tiếng. Cập nhật sceneGoals theo bản mới."
    : "Bản 15 giây còn thiếu tiếng. Viết lại scripts.direct đủ target.min–target.max tiếng, giữ kiểu mở, giọng, ý chính và cụm giá. Thêm ở giữa một dữ kiện đúng mẫu giúp chọn. Grok nói hơi nhanh cho hết 15 giây. Không câu rỗng, không bịa tình huống, không kéo dài câu mở hay lời mời giỏ.";
  const photos = base.input.find((row) => row.role === "user")?.content?.filter((part) => part.type === "input_image") || [];
  const comboRule = packet.price?.comboRule || "";
  const instructions = writerInstructions(packet.durationRequested) + (comboRule ? "\n" + comboRule + " Bắt buộc nhắc số lượng này trong câu nói giá." : "")
    + priceHookInstruction(packet) + (packet.product?.size?.instruction ? "\n" + packet.product.size.instruction : packet.product?.size ? "\n" + sizeInstruction(null) : "");
  return narrationRequest(base.model, instructions, packet, photos);
}

export function narrationSyllableCounts(script) {
  const options = script?.voiceOptions || {};
  return Object.fromEntries(
    Object.entries(options).map(([key, lines]) => [
      key,
      countSpeech(Array.isArray(lines) ? lines.join(" ") : String(lines || "")),
    ]),
  );
}

// Use only the filtered evidence already sent to the writer. Never count the
// price, examples, photo count or unselected variants as reasons to write more.
function availableDetails(product) {
  const facts = [...product.voiceLines, ...product.points.map(point => point.text)];
  const unique = new Map();
  for (const text of facts) {
    const key = text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (key && !unique.has(key)) unique.set(key, { voiceLines: [text], points: [] });
  }
  return [...unique.values()];
}

export function narrationNeedsExpand(script, duration, writer) {
  if (Number(duration) === 30) {
    const text = script?.voiceScript;
    if (!writer || !text || countSpeech(text) >= speechTarget(30).preferredMin) return false;
    const packet = narrationPacket(writer);
    if (/(?:viết|nói|thoại|video|giữ|bản) (?:thật |thật là )?ngắn|tối đa \d+|\d+\s*(?:giây|s\b|câu|tiếng|từ)/iu.test(packet.style)) return false;
    const details = availableDetails(packet.product);
    return details.length >= 3 && details.some(fact => !mentionedPoints(fact, text).length);
  }
  const { min } = speechTarget(15);
  const counts = Object.values(narrationSyllableCounts(script));
  if (!counts.length) return true;
  return Math.max(...counts) < min;
}

// Extra length alone is insufficient. Both versions have passed prepareNarration.
export function preferExpandedNarration(original, revised, writer) {
  const first = original.voiceScript;
  const next = revised.voiceScript;
  if (speechSeconds(next) <= speechSeconds(first)) return false;
  const initial = original.voiceReview.find(row => row.selected);
  const candidate = revised.voiceReview.find(row => row.selected);
  if (!initial || !candidate || candidate.missesOpening || candidate.score < initial.score) return false;
  const prices = spokenPriceMentions(first);
  if (prices.length && JSON.stringify(prices) !== JSON.stringify(spokenPriceMentions(next))) return false;
  if (obviousHandling(next)) return false;
  const middle = speechSentences(next).slice(1, -1).join(" ");
  const facts = availableDetails(narrationPacket(writer).product);
  const newFact = facts.some(fact => !mentionedPoints(fact, first).length && mentionedPoints(fact, middle).length);
  const repairedSpec = speechSentences(first).some(nakedSpec) && !speechSentences(next).some(nakedSpec);
  return newFact || repairedSpec;
}

export function buildDirectorRequest({ model, product, images, character, settings = {}, history = [], systemPrompt }, script) {
  const { card, price } = requestFacts(product, settings);
  if (!script?.scenes?.length || Math.abs(sceneSpan(script.scenes) - durationOf(script)) > 1) {
    throw new Error("Lời thoại chưa khớp thời lượng.");
  }
  const format = FORMATS[settings.format] ? settings.format : "auto";
  const face = ["presenter", "hybrid", "auto"].includes(format) && !!character?.images?.length;
  const lockedLines = script.scenes.map(({ start, end, dialogue }, i) => ({
    id: `shot_${i + 1}`, start, end, dialogue,
  }));
  const rules = String(settings?.complianceRules || DEFAULT_COMPLIANCE_RULES);
  const selectedSku = price.selectedSku || "";
  const packet = {
    durationRequested: durationOf(script),
    lockedLines,
    environment: settings.environment || "",
    outfit: settings.outfit || "",
    buyerNeed: script.buyerNeed,
    sellingPoint: script.sellingPoint,
    continuityLock: settings.continuityLock !== false,
    aspect: "9:16",
    formatRequested: format,
    channelNiche: settings.niche === "tet" ? "tet" : "general",
    price: { speak: price.speak, shown: price.verified ? price.shown : "", verified: price.verified },
    skuRule: settings?.usePagePrice
      ? "Sell the product on the page. selectedSku only locks appearance. Do not tell the viewer to choose another version."
      : "Keep the selected SKU. Do not switch the viewer to a different edition.",
    selectedSku,
    skuLock: selectedSku
      ? `Use only this variant: ${selectedSku}`
      : "Use the product on the page. Do not switch to another edition.",
    notIncluded: card.notIncluded || [],
    complianceVersion: String(settings?.complianceVersion || COMPLIANCE_VERSION),
    product: card,
    characterRule: face
      ? "Product photos come first, then presenter photos. Use this presenter and the product together."
      : "No character photos. Use pov or product with voiceover only.",
    character: face
      ? { name: character.name || "", lock: character.lock || "" }
      : null,
    recentVideos: history.slice(0, 4).map((row) => ({ concept: row.concept, caption: row.caption })),
  };
  if (rules !== DEFAULT_COMPLIANCE_RULES) packet.extraRules = rules;
  const content = [];
  for (const image of (images || []).slice(0, 6)) {
    const url = image.dataUrl || image.url;
    if (!url) continue;
    content.push({ type: "input_image", image_url: url, detail: "low" });
  }
  if (face) {
    for (const url of (character?.images || []).slice(0, 2)) {
      if (url) content.push({ type: "input_image", image_url: url, detail: "low" });
    }
  }
  return requestBody(model, developerPrompt(systemPrompt), packet, "affiliate_direction", directorSchema(lockedLines), content);
}

export function estimateCost(model, usage) {
  const input = Number(usage?.input_tokens || usage?.prompt_tokens || 0);
  const output = Number(usage?.output_tokens || usage?.completion_tokens || 0);
  const rate = MODEL_RATES[normalizeModel(model)] || MODEL_RATES[model];
  const usd = rate ? (input * rate[0] + output * rate[1]) / 1_000_000 : null;
  return { input, output, usd };
}

export function extractOutputText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text;
  const chunks = [];
  for (const item of data?.output || []) {
    for (const part of item?.content || []) {
      if (part?.type === "refusal" && part.refusal) {
        const error = new Error(part.refusal);
        error.code = "refusal";
        throw error;
      }
      if (part?.text) chunks.push(part.text);
    }
  }
  return chunks.join("\n").trim();
}

export function parsePack(raw) {
  let pack;
  try {
    pack = readStage(raw);
  } catch (error) {
    return { ok: false, error: error.message };
  }
  return normalizePack(pack);
}

function normalizePack(pack) {
  if (!pack || typeof pack !== "object" || !pack.productName) {
    return { ok: false, error: "JSON thiếu tên sản phẩm." };
  }
  pack.scenes = Array.isArray(pack.scenes) ? pack.scenes : [];
  pack.hookCandidates = Array.isArray(pack.hookCandidates) ? pack.hookCandidates : [];
  pack.factsFromPage = Array.isArray(pack.factsFromPage) ? pack.factsFromPage : [];
  pack.seenInImages = Array.isArray(pack.seenInImages) ? pack.seenInImages : [];
  pack.compliance = Array.isArray(pack.compliance) ? pack.compliance : [];
  if (pack.scripts && pack.scenes.length && pack.scenes.every((scene) => scene && typeof scene === "object")) {
    const options = {};
    for (const key of VOICES) {
      const raw = pack.scripts[key];
      if (!Array.isArray(raw) || !raw.length || !raw.every((line) => typeof line === "string" && line.trim())) continue;
      const lines = raw.map((line) => line.replace(/\s+/g, " ").trim());
      options[key] = lines.length === pack.scenes.length ? lines : splitVoice(lines.join(" "), pack.scenes);
    }
    const first = Object.values(options)[0];
    if (first) {
      pack.voiceOptions = options;
      pack.scenes.forEach((scene, index) => { scene.dialogue = first[index]; });
    }
    delete pack.scripts;
  }
  if (!pack.scenes.length || pack.scenes.some((scene) => !scene || typeof scene.dialogue !== "string")) {
    return { ok: false, error: "Dữ liệu phân cảnh không hợp lệ." };
  }
  syncSpeech(pack);
  if (!pack.voiceScript) return { ok: false, error: "Chưa có lời thoại trong các cảnh." };
  return { ok: true, pack };
}

function speechFailure(note) {
  return note.status === "fail" && ["Giá", "SKU", "Phụ kiện", "Timeline", "Dữ kiện"].includes(note.item);
}

function similarTake(a, b) {
  const clean = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (clean(a.voice) === clean(b.voice)) return true;
  const middle = (take) => clean(take.lines.slice(1, -1).join(" "));
  const left = middle(a);
  const right = middle(b);
  if (left === right && countSpeech(left) >= 6) return true;
  if (countSpeech(left) < 12 || countSpeech(right) < 12) return false;
  const pairs = (line) => {
    const words = line.split(" ");
    return new Set(words.slice(1).map((word, i) => words[i] + " " + word));
  };
  const x = pairs(left);
  const y = pairs(right);
  return [...x].filter((pair) => y.has(pair)).length >= 0.8 * Math.max(x.size, y.size);
}

// Evaluate sales copy without shot durations or visuals. Keep the safety checks shared
// with the editor. Legacy array responses can still carry intentional line breaks.
function rankVoice(candidate, price, card, product, history, prose) {
  const voice = candidate.voiceScript.toLowerCase();
  const hook = candidate.hook.toLowerCase();
  const duration = durationOf(candidate);
  const notes = reviewPack(candidate, product, history.slice(0,4), prose);
  const failure = notes.find(speechFailure);
  const ceiling = price.phrase ? spokenPriceAmounts(price.phrase)[0] : 0;
  const hookPrices = spokenPriceMentions(hook);
  const priceFirst = price.phrase
    ? hook.includes(price.phrase) || hookPrices.length > 0
    : hookPrices.length > 0;
  const missesOpening = (candidate.hookStrategy === "price" && !priceFirst)
    || (candidate.hookStrategy === "question" && !hook.includes("?"))
    || (candidate.hookStrategy === "benefit" && priceFirst && /^(?:chưa tới|chưa đến|chưa đầy|dưới|tầm|khoảng|gần|sát|cỡ|giá|chỉ với)/iu.test(hook));
  const sentences = speechSentences(voice);
  const closing = invitationLength(sentences.at(-1));
  const body = closing ? sentences.slice(0, -1) : sentences;
  const hits = mentionedPoints(card, body.join(" "));
  const concerns = [];
  const count = countSpeech(voice);
  const {min,max} = speechRange(duration);
  // A list of specs must not outscore a coherent reason to buy just by length.
  let score = 2 * Math.min(hits.length, 2);
  function penalize(points, reason) {
    score -= points;
    concerns.push(reason);
  }
  if (missesOpening) concerns.push("Chưa đúng cách mở đã chọn.");
  // Don't reward stock connectors, a particular opening or a made-up inconvenience.
  // Comparable readings keep the author's original phrasing and order.
  if (duration === 15) {
    const middle = body.slice(1).join(" ");
    const target = speechTarget(duration);
    if (count >= target.min && count <= target.max) score += 2;
    // A long invitation should never buy points by filling the entire time slot.
    if (closing > 10) penalize(Math.min(6, closing - 10), "Câu chốt lấn thời gian giới thiệu sản phẩm.");
    if (countSpeech(middle) >= 26 && body.length >= 3) score += 2;
    if (body.some(line => countSpeech(line) > 17 && !/[,;:…]/u.test(line))) {
      penalize(2, "Câu dài thiếu chỗ ngắt tự nhiên giữa các cảnh.");
    }
  }
  if (duration === 30) {
    if (price.speak === "soft" && price.phrase && !spokenPriceAmounts(voice).length) {
      penalize(4, "Thiếu giá đã chọn. Nối giá với điều khách nhận được.");
    }
    if (careEvidence(card) && !hits.includes("vệ sinh") && body.length <= 2) {
      concerns.push("Có thể thay lời khuyên chung bằng cách vệ sinh cụ thể trong mô tả.");
    }
  }
  if (price.phrase && voice.includes(price.phrase)) {
    hits.push("giá");
    score += 1;
  } else if (price.speak !== "none" && spokenPriceAmounts(voice).length) {
    hits.push("giá");
    score += 1;
  }
  if (count < min || count > max) {
    const gap = count < min ? min - count : count - max;
    const weight = count < min ? Math.min(18, Math.ceil(60 * gap / min)) : Math.min(8, Math.ceil(gap / 5));
    penalize(weight,
      count < min
        ? `Còn ngắn (${count}/${min} tiếng) — cần thêm câu giữa có căn cứ.`
        : "Dễ phải đọc gấp.");
  }
  // Repeating one invitation across several old videos is a single, minor signal.
  const repeated = notes.filter(n => n.item === "Trùng");
  if (repeated.length) penalize(repeated.some(n => !n.note.includes("CTA")) ? 2 : 1, "Trùng cách nói với video gần đây.");
  for (const { item, note } of notes) {
    if (item === "Lời thoại" && !/^(?:Khoảng |Mới \d+ tiếng|Nên rút khoảng )/u.test(note)) penalize(3, note);
    if (item === "Hook" || item === "Thời lượng") penalize(1, note);
  }
  return { voice, failure, hits, concerns, count, closingCount: closing, score, missesOpening };
}

// Work only on the chosen prose. Prefer complete thoughts, then clause boundaries.
// Never cut in a multi-word price or change the spoken text.
export function cutNarration(text, duration) {
  const limit = Number(duration) === 15 ? 17 : 32;
  const lines = [];
  const sentences = sealSpeechLines(speechSentences(text));
  for (let sentence of sentences) {
    while (countSpeech(sentence) > limit) {
      const words = sentence.split(/\s+/);
      const amounts = [...sentence.matchAll(PRICE_WORDS), ...sentence.matchAll(PRICE_DIGITS)];
      const target = words.length / Math.ceil(words.length / limit);
      let best = -1;
      let cost = Infinity;
      for (let i = 5; i <= Math.min(limit, words.length - 3); i++) {
        const boundary = words.slice(0, i).join(" ").length;
        if (amounts.some(m => m.index < boundary && boundary < m.index + m[0].trimEnd().length)) continue;
        // Keep a result clause intact instead of cutting between its subject and verb.
        const penalty = /[,;:…]$/u.test(words[i - 1]) ? 0
          : /^(?:nên|thành ra|vậy là) /iu.test(words.slice(i, i + 3).join(" ")) && words.length - i >= 6 ? 2
          : /^(?:mà|rồi|nên|và|còn|nhưng|để|vừa|giúp|khỏi|khi|thì|lại|đỡ|với)$/iu.test(words[i]) ? 14 : 8;
        const value = Math.abs(i - target) + penalty;
        if (value < cost) { best = i; cost = value; }
      }
      if (best < 1) break;
      lines.push(words.slice(0, best).join(" "));
      sentence = words.slice(best).join(" ");
    }
    if (sentence) lines.push(sentence);
  }
  for (let i = 1; i < lines.length; i++) {
    if (countSpeech(lines[i]) >= 10 || invitationLength(lines[i])) continue;
    if (/[.!?…]["”’)]*$/u.test(lines[i - 1])) continue;
    lines.splice(i - 1, 2, `${lines[i - 1]} ${lines[i]}`);
    i -= 1;
  }
  // Keep the first and last utterance intact when merging very short fragments.
  while (lines.length > 3) {
    let at = -1;
    let cost = Infinity;
    for (let i = 1; i < lines.length - 2; i++) {
      // Do not attach a trailing clause to the next complete thought.
      if (lines.length <= 12 && /[.!?…]["”’)]*$/u.test(lines[i])) continue;
      const a = countSpeech(lines[i]), b = countSpeech(lines[i + 1]);
      if (lines.length <= 12 && (a + b > limit || Math.min(a, b) >= 6)) continue;
      if (a + b < cost) { at = i; cost = a + b; }
    }
    if (at < 0) break;
    lines.splice(at, 2, lines[at] + " " + lines[at + 1]);
  }
  return lines;
}

// Require the whole source phrase, including any conditions. Only allow simple
// spoken framing around it. A shared keyword alone cannot justify adding a claim.
function supportedDetail(value, card, body) {
  if (typeof value !== "string") return "";
  const line = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (countSpeech(line) < 6 || countSpeech(line) > 16 || !/^[\p{L} ,]+[.!]$/u.test(line)
      || invitationLength(line) || narrationRisk(line) || spokenPriceAmounts(line).length
      || /(?:giá|bảo hành|khuyến mãi|giảm cân|điều trị|tuyệt đối|cam kết|hiệu quả|tốt nhất)/iu.test(line)) return "";
  const clean = s => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const words = clean(line);
  const before = clean(body);
  const existing = new Set(mentionedPoints(card, body));
  if (!mentionedPoints(card, line).some(point => !existing.has(point))) return "";
  for (const source of [...card.voiceLines, ...card.points.map(point => point.text)]) {
    const fact = clean(source);
    if (countSpeech(fact) < 2 || before.includes(fact) || /(?:không|chưa|ngoại trừ|riêng mẫu|tùy mẫu)/u.test(fact)) continue;
    const parts = (" " + words + " ").split(" " + fact + " ");
    if (parts.length !== 2) continue;
    const prefix = parts[0].trim().replace(/^(?:mẫu|món|loại|cái|sản phẩm) này(?: |$)/u, "")
      .replace(/^(?:còn|cũng)(?: |$)/u, "");
    if (["", "có", "giúp", "dùng để", "để"].includes(prefix)
        && /^(?:nữa|luôn|nè|nha|nghen|nữa nè|luôn nha)?$/u.test(parts[1].trim())) return line;
  }
  return "";
}

function refineShortTake(take, detail, card) {
  const { min, max } = speechTarget(15);
  const lines = take.lines.slice();
  const last = lines.pop();
  if (lines.length < 2) return "";
  if (!invitationLength(last)) {
    // Keep the result last. Check the whole take so the new fact cannot echo it.
    const count = countSpeech(take.text);
    if (count >= min) return "";
    const addition = supportedDetail(detail, card, take.text);
    const total = count + countSpeech(addition);
    if (!addition || total < speechRange(15).min || total > max) return "";
    return [...lines, addition, last].join(" ");
  }
  // Only strip a generic lead-in. Never discard a price, SKU or condition of use.
  const closing = countSpeech(last) > 10
    ? last.replace(/^(?:nếu )?(?:(?:mọi người|cả nhà|anh chị|bạn) )?(?:đang )?(?:ưng|thấy hợp|thích|quan tâm|cần|lựa|chọn)(?: mẫu này| món này| cho (?:[a-zà-ỹ]+ )?nhà mình)?(?: thì|,)?\s+(?=(?:xem|coi|ngó|ghé|tham khảo) )/iu, "")
    : last;
  if (countSpeech(closing) < 5 || countSpeech(closing) > 10) return "";
  const cta = closing === last ? last : closing[0].toUpperCase() + closing.slice(1);
  const body = lines.join(" ");
  const count = countSpeech(body) + countSpeech(cta);
  if (count < min) {
    const addition = supportedDetail(detail, card, body);
    const total = count + countSpeech(addition);
    if (addition && total >= speechRange(15).min && total <= max) lines.push(addition);
    else if (cta === last || count < speechRange(15).min) return "";
  } else if (cta === last) return "";
  return [...lines, cta].join(" ");
}

export function selectVoice(pack, price, product, history = [], retime = false, preferred = "", alternateOpenings = {}, extraDetail = {}) {
  if (!pack.voiceOptions) return applyVoicePrice(pack, price);
  // Legacy scene packs lack the selection metadata used by reviewPack.
  if (!pack.priceModeRequested && price.requested) {
    pack.priceModeRequested = price.requested;
    pack.selectedSkuIndex = price.skuIndex ?? null;
    pack.confirmedSkuPrice = price.verified ? price.shown : "";
    pack.usePagePrice = price.skuIndex == null && price.verified;
  }
  const card = productCard(product, price.selectedSku, writerEvidence(product, price.selectedSku));
  const duration = durationOf(pack);
  const ranked = [];
  function evaluate(key, source) {
    const paragraph = typeof source === "string";
    const lines = paragraph ? [source] : source;
    const scenes = retime ? lines.map(dialogue => ({ dialogue }))
      : pack.scenes.map((scene, i) => ({ ...scene, dialogue: lines[i] }));
    const candidate = { ...pack, scenes };
    if (key !== preferred) applyVoicePrice(candidate, price);
    const normalized = syncSpeech(candidate);
    const assessment = rankVoice(candidate, price, card, product, history, retime);
    return { key, paragraph, lines: paragraph ? speechSentences(candidate.voiceScript) : normalized,
      text: candidate.voiceScript, hook: candidate.hook, ...assessment };
  }
  // Compare each replacement with its own paragraph. Never rewrite a user's approved edit.
  for (const [key, source] of Object.entries(pack.voiceOptions)) {
    const original = evaluate(key, source);
    const proposed = alternateOpenings?.[key];
    const first = typeof proposed === "string" ? proposed.trim().replace(/\s+/g, " ") : "";
    const pair = [original];
    // Keep the setup for an immediate spoken answer when trying alternate hooks.
    const needsQuestion = duration === 30 && !original.failure && !original.missesOpening && original.hook.endsWith("?");
    if (retime && !preferred && original.paragraph && (!needsQuestion || first.endsWith("?")) && /[.!?…]$/u.test(first)
        && speechSentences(first).length === 1 && countSpeech(first) >= 4 && countSpeech(first) <= 22
        && !/giỏ|mua ngay|chốt đơn/iu.test(first)) {
      const alt = evaluate(key, swapOpening(original.text, first));
      const priceCount = spokenPriceAmounts(alt.text).length;
      if (!alt.failure && alt.hook !== original.hook && alt.lines.slice(1).join(" ") === original.lines.slice(1).join(" ")
          && !alt.missesOpening && priceCount <= 1 && (priceCount || !spokenPriceAmounts(original.hook).length)) {
        pair.push(alt);
      }
    }
    pair.sort((a,b) => Number(!!a.failure) - Number(!!b.failure)
      || Number(a.missesOpening) - Number(b.missesOpening) || b.score - a.score);
    const [winner, other] = pair;
    if (other && !other.failure && !other.missesOpening) winner.openings = [winner.hook, other.hook];
    if (retime && !preferred && duration === 15 && winner.paragraph && !winner.failure) {
      const revised = refineShortTake(winner, extraDetail?.[key], card);
      if (revised) {
        const option = evaluate(key, revised);
        if (!option.failure && option.score > winner.score && option.hook === winner.hook
            && cutNarration(option.text, duration).length <= 5) {
          option.openings = winner.openings;
          if (option.lines.length > winner.lines.length) option.addedLine = option.lines.at(-2);
          ranked.push(option);
          continue;
        }
      }
    }
    ranked.push(winner);
  }
  if (preferred) {
    const chosen = ranked.find(r => r.key === preferred);
    if (!chosen) throw new Error("Bản bạn chọn chưa có lời thoại.");
    if (chosen.failure) throw new Error(chosen.failure.note);
  }
  ranked.sort((a,b) => Number(!!a.failure) - Number(!!b.failure)
    || Number(b.key === preferred) - Number(a.key === preferred)
    || Number(a.missesOpening) - Number(b.missesOpening) || b.score - a.score);
  const best = ranked[0];
  if (!best) throw new Error("Không có lời thoại để chọn.");
  if (best.failure && retime) throw new Error(best.failure.note);
  const distinct = [];
  for (const row of ranked) {
    if (row.failure && row !== best) continue;
    if (distinct.some(other => similarTake(row, other))) continue;
    distinct.push(row);
  }
  pack.voiceChoice = best.key;
  // The writer often stops on the result. Add the cart line here when it forgot.
  if (retime && !preferred) {
    const lined = withCartLine(best.text);
    if (lined !== best.text) {
      best.text = lined;
      best.paragraph = true;
      best.lines = speechSentences(lined);
    }
  }
  // Only now turn the winner into a timeline. Other takes fit those fixed visuals.
  const cuts = best.paragraph ? cutNarration(best.text, duration) : sealSpeechLines(best.lines);
  const spokenFor = speechSeconds(cuts.join(" "), duration);
  // 15s preset stays 15s for every SKU. Do not shrink the video to the spoken estimate (~13s).
  if (retime && Number(duration) === 15) {
    pack.duration = 15;
    pack.durationSec = 15;
    pack.scenes = timeSpeech(cuts, 15, 15);
  } else if (retime && spokenFor) {
    pack.duration = spokenFor;
    pack.durationSec = spokenFor;
    pack.scenes = timeSpeech(cuts, spokenFor, duration);
  } else if (retime) pack.scenes = timeSpeech(cuts, duration, duration);
  else pack.scenes.forEach((scene, index) => { scene.dialogue = cuts[index]; });
  pack.voiceOptions = {};
  pack.voiceReview = [];
  for (const row of distinct) {
    const { key, hits, concerns, score, count } = row;
    const lines = row === best ? cuts : row.paragraph ? cutNarration(row.text, duration) : row.lines;
    let aligned = lines;
    if (lines.length !== pack.scenes.length) {
      const offset = lines.length > 2 && pack.scenes.length > 2 ? 1 : 0;
      const middle = splitVoice(lines.slice(offset, -1).join(" "), pack.scenes.slice(offset, -1));
      aligned = [...lines.slice(0, offset), ...middle, lines.at(-1)];
      if (aligned.join(" ").trim() !== row.text || !aligned.every(Boolean)) {
        aligned = splitVoice(row.text, pack.scenes);
      }
    }
    if (aligned.every(Boolean) && aligned.join(" ") === row.text) {
      if (row.addedLine) {
        (pack.visualIdeas ??= []).push({
          phrase: row.addedLine, beat: "Product detail", spoken: "voiceover",
          visual: "Hold a closer view of the same product in place.", delivery: "Warm and conversational.",
        });
      }
      pack.voiceOptions[key] = aligned;
      if (row.openings) (pack.openingOptions ??= {})[key] = row.openings;
      pack.voiceReview.push({ key, selected: key === best.key, hits, concerns, score, count, closingCount: row.closingCount, missesOpening: row.missesOpening });
    }
  }
  syncSpeech(pack);
}
function readStage(raw) {
  try {
    const text = String(raw || "").trim();
    return JSON.parse(text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] || text);
  } catch {
    throw new Error("GPT không trả JSON hợp lệ.");
  }
}

export function prepareNarration(raw, { product, settings = {}, history = [], images = [] }, preferred = "") {
  const result = readStage(raw);
  const { duration, price, card } = requestFacts(product, settings);
  const nonempty = (value) => typeof value === "string" && value.trim();
  const scripts = {};
  for (const key of VOICES) {
    const lines = result?.scripts?.[key];
    if (nonempty(lines) && countSpeech(lines)) {
      const paragraph = lines.trim().replace(/^"+|"+$/g, "").replace(/\s+/g, " ").replace(/\s+([.,!?])/g, "$1").trim();
      if (speechSentences(paragraph).length >= 2) scripts[key] = paragraph;
    } else if (Array.isArray(lines) && lines.length >= 2 && lines.length <= 12 && lines.every((line) => nonempty(line) && countSpeech(line))) {
      scripts[key] = lines.map((line) => line.trim().replace(/^"+|"+$/g, "").replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim());
    }
  }
  const first = Object.values(scripts)[0];
  if (!first || !nonempty(result.buyerNeed) || !nonempty(result.sellingPoint)) {
    throw new Error("Thiếu điểm bán hoặc đoạn thoại hoàn chỉnh.");
  }
  const pack = {
    productName: card.name, duration, durationSec: duration, requestedDuration: duration,
    followSpeech: duration === 30,
    sceneGoals: Array.isArray(result.sceneGoals) ? result.sceneGoals : undefined,
    direction: result.direction || {},
    hasProductPhotos: !!settings.writerPhotos && images.some(i => i.dataUrl || i.url),
    visualIdeas: Array.isArray(result.visualIdeas) ? result.visualIdeas : [],
    buyerNeed: result.buyerNeed, sellingPoint: result.sellingPoint,
    hookStrategy: priceHookWanted(narrationOpening(settings, price), price) ? "price" : narrationOpening(settings, price), requestedTakes: REQUEST_VOICES.length,
    voiceOptions: scripts,
    priceModeRequested: price.requested, selectedSkuIndex: price.skuIndex ?? null,
    confirmedSkuPrice: settings.usePagePrice ? (price.shown || "") : (settings.confirmedSkuPrice || ""),
    usePagePrice: !!settings.usePagePrice,
  };
  selectVoice(pack, price, product, history, true, preferred, result.alternateOpenings, result.extraDetail);
  const parsed = normalizePack(pack);
  if (!parsed.ok) throw new Error(parsed.error);
  const failure = reviewPack(pack, product, history).find(speechFailure);
  if (failure) throw new Error(failure.note);
  return pack;
}

export function assembleDirection(raw, narration) {
  const result = readStage(raw);
  const fields = directorSchema([]).properties;
  const validShots = result?.shots && Object.keys(result.shots).length === narration.scenes.length;
  if (!validShots || typeof result.productName !== "string" || !result.productName.trim() || !fields.format.enum.includes(result.format)) {
    throw new Error("Thiếu tên sản phẩm, định dạng hoặc số cảnh không khớp lời thoại.");
  }
  // Only the visual fields belong to the director. Never accept rewritten lines or timestamps.
  const pack = { ...narration };
  for (const [key, field] of Object.entries(fields)) {
    if (key === "shots") continue;
    if (field.type === "array" ? Array.isArray(result[key]) : typeof result[key] === "string") {
      pack[key] = result[key];
    }
  }
  pack.scenes = narration.scenes.map((line, index) => {
    const shot = result.shots[`shot_${index + 1}`];
    if (typeof shot?.visual !== "string" || !shot.visual.trim() || !["voiceover", "dialogue"].includes(shot.spoken)) {
      throw new Error(`Thiếu hình ảnh hoặc cách nói ở cảnh ${index + 1}.`);
    }
    if ([shot.visual, shot.action].some(value => /^\s*(?:Vietnamese\s+)?(?:dialogue|voiceover)\s*:/im.test(value))) {
      throw new Error(`Cảnh ${index + 1} có lời thoại lẫn trong mô tả hình ảnh.`);
    }
    const spoken = presenterMode(pack.format) === "none" ? "voiceover" : shot.spoken;
    return { ...line, visual: composeVisual(shot), spoken };
  });
  const direction = result.direction || {};
  const directed = universalPack({
    ...pack, direction, usesPresenter: presenterMode(pack.format) !== "none",
    duration: durationOf(pack), visualIdeas: [],
  }, { settings: { environment: pack.environment || direction.environment, outfit: pack.outfit || direction.outfit },
    sku: pack.selectedSkuName, hasPhotos: !!pack.seenInImages?.length });
  const scenes = pack.scenes.map((scene, i) => {
    const shot = result.shots[`shot_${i + 1}`];
    const beat = shot.beat && !finishedView(shot.beat) ? shot.beat : directed.scenes[i].beat;
    return { ...scene, cutaway: shot.motion === "finished" ? "" : shot.cutaway, beat, delivery: shot.delivery || directed.scenes[i].delivery };
  });
  directed.scenes = planCutaways(scenes, directed.duration);
  return directed;
}

/** Both durations share the writer's semantic plan. No additional request. */
export function assembleLocalPack(narration, { product, character, price, settings = {} } = {}) {
  if (!narration?.scenes?.length) throw new Error("Chưa có lời thoại để dựng prompt.");
  const card = productCard(product, price?.selectedSku, writerEvidence(product, price?.selectedSku));
  const asked = FORMATS[settings.format] ? settings.format : "auto";
  const face = !isFacelessFormat(asked) && !!(character?.images?.length || character?.referenceImages?.length);
  const format = isFacelessFormat(asked) ? asked : face ? (asked === "presenter" ? asked : "hybrid") : "product";
  const sku = appearanceSkuLabel(price?.selectedSku);
  const name = promptProductName(product, card.name || narration.productName || "selected item");
  const timed = Math.round(Number(narration.durationSec ?? narration.duration) || 0);
  const duration = timed >= 6 ? timed : resolveVideoDuration(settings.duration, narration.duration);
  return universalPack({
    ...narration, duration, durationSec: duration, productName: name, format, usesPresenter: face,
    skuSummary: sku || (settings.usePagePrice ? "Sản phẩm gốc trên trang" : ""),
    concept: narration.direction?.creative || narration.sellingPoint || name,
    unverifiedClaims: [], coverTitle: name.slice(0, 40),
    coverPrompt: `Clear 9:16 product photo of ${name}, matching the uploaded references.`,
    caption: localCaption(card, narration), hashtags: localHashtags(card),
    priceSpeak: price?.speak, selectedSkuPrice: price?.shown, notIncluded: excludedFromListing(product),
  }, { settings, character, sku, hasPhotos: narration.hasProductPhotos });
}

// Saved low-motion drafts remain readable.
const LOW_MOTION_30 = "Keep the exact reference SKU stationary on a surface in every shot. Change angles or background only on hard cuts. No carrying, handling or room walk-through.";

function localCaption(card, narration) {
  const tip = String(narration.sellingPoint || card.voiceLines?.[0] || "").replace(/\s+/g, " ").trim();
  const sold = card.sold ? String(card.sold).trim() : "";
  const line1 = tip && tip.length < 80 ? tip : (card.name || "Món này").slice(0, 60);
  const line2 = sold || "Coi mẫu trong giỏ nha.";
  return `${line1}\n${line2}`.slice(0, 220);
}

function localHashtags(card) {
  const words = String(card.name || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g) || [];
  const tags = [];
  for (const word of words) {
    if (word.length < 3 || tags.includes(word)) continue;
    tags.push(word);
    if (tags.length >= 4) break;
  }
  if (card.shop) tags.push(String(card.shop).replace(/\s+/g, "").slice(0, 24));
  return tags.slice(0, 5);
}

function dialogueOf(pack) {
  const scenes = (pack?.scenes || []).map((scene) => scene.dialogue).filter(Boolean);
  return [pack?.hook, pack?.voiceScript, ...scenes].filter(Boolean).join("\n");
}

export const syllableCount = countSpeech;

export function speechFloor(duration) {
  const { min } = speechRange(duration);
  return { min, label: Number(duration) <= 15 ? "15 giây" : "30 giây" };
}

function durationOf(pack) {
  return Number(pack?.duration || pack?.durationSec) || 30;
}

function sceneSpan(scenes) {
  const ends = (scenes || []).map((scene) => Number(scene?.end)).filter((n) => Number.isFinite(n));
  return ends.length ? ends[ends.length - 1] : 0;
}

export function spokenTooLong(scene) {
  const seconds = Math.max(0, Number(scene?.end) - Number(scene?.start));
  const chars = String(scene?.dialogue || "").replace(/\s+/g, "").length;
  if (!seconds || !chars) return false;
  return chars / seconds > 18;
}

export function reviewPack(pack, product, history, proseOnly = false) {
  const notes = [];
  const spoken = dialogueOf(pack);
  const sceneDialogue = (pack?.scenes || []).map((scene) => scene.dialogue).filter(Boolean).join("\n");
  const risk = narrationRisk(sceneDialogue || spoken, product);
  if (risk) notes.push({ item: "Dữ kiện", status: "fail", note: risk });
  const card = listingCard(product);
  if (card.name && pack.productName && !card.name.includes(pack.productName) && !pack.productName.includes(card.name.slice(0, 24))
      && cleanTitle(pack.productName) !== productCard(product).name) {
    notes.push({ item: "Tên sản phẩm", status: "fail", note: "Tên trong prompt không khớp sản phẩm đang mở." });
  }
  const price = resolvePriceMode(product, pack.priceModeRequested, {
    skuIndex: pack.usePagePrice ? "" : pack.selectedSkuIndex,
    confirmedSkuPrice: pack.confirmedSkuPrice,
    usePagePrice: !!pack.usePagePrice,
  });
  if (/nắp (?:bằng )?(?:kính|inox)|nhìn (?:qua|xuyên) (?:kính|nắp)/iu.test(sceneDialogue) &&
      salesEvidence(product, price.selectedSku).lidConflict) {
    notes.push({ item: "Dữ kiện", status: "fail", note: "Thông tin chất liệu nắp mâu thuẫn. Chỉ nói có nắp cho tới khi xác nhận." });
  }
  const real = priceValue(price.shown);
  const speech = sceneDialogue || spoken;
  const unitLine = verifiedUnitLine(product, pack.requestedDuration ?? durationOf(pack), price, pack.usePagePrice);
  // Only exempt the exact computed sentence after a truthful bundle total.
  // Other prices, changes to its wording and repeated unit prices still get checked.
  const unitAt = unitLine ? speech.indexOf(unitLine) : -1;
  const validUnit = unitAt > 0 && /[.!?]\s+$/.test(speech.slice(0, unitAt))
    && spokenPriceMentions(speech.slice(0, unitAt)).some(m => truthfulPriceMention(m, real));
  const mentions = spokenPriceMentions(validUnit ? speech.replace(unitLine, "") : speech);
  const saysMoney = /₫|vnđ|\bvnd\b|giá\s*\d/i.test(spoken);
  const namedPrice = mentions.length > 0 || saysMoney;
  const misleading = mentions.some((mention) => real && !truthfulPriceMention(mention, real))
    || vagueCheapClaim(spoken, real);
  if (misleading) {
    notes.push({ item: "Giá", status: "fail", note: "Số tiền hoặc ngưỡng giá trong lời thoại không đúng với giá SKU đã khớp." });
  }
  const ceilingAmount = price.phrase ? spokenPriceAmounts(price.phrase)[0] : 0;
  const softPriceHit = mentions.some((mention) => mention.amount === ceilingAmount && (mention.kind === "below" || mention.kind === "approximate"));
  if (price.speak === "soft" && price.phrase && !namedPrice) {
    notes.push({ item: "Giá", status: "warn", note: "Thoại chưa nhắc giá. Thêm một lần cụm mềm đúng mốc: chưa tới, khoảng, gần, tầm…" });
  }
  if (price.speak === "soft" && namedPrice && !softPriceHit && !sceneDialogue.toLowerCase().includes(price.phrase)) {
    notes.push({ item: "Giá", status: "warn", note: `Nói “${price.phrase}” hoặc một kiểu mềm cùng mốc (khoảng / gần / tầm) để người nghe dễ nhớ.` });
  }
  if (price.speak === "none" && namedPrice) {
    notes.push({ item: "Giá", status: "fail", note: "Giá các loại chưa khớp, hoặc đang chọn không nói giá." });
  }
  if (pack.usePagePrice && /chọn\s+bản|bản\s+(?:mới|cũ)\s+trong\s+giỏ/i.test(sceneDialogue)) {
    notes.push({ item: "SKU", status: "fail", note: "Đang bán đúng món trên trang. Không kêu người xem chọn bản mới hay bản cũ." });
  }
  if (/\bcombo\b/i.test(sceneDialogue) && !pageSaysCombo(card.name) && !pageSaysCombo(price.selectedSku)) {
    notes.push({ item: "Hook", status: "warn", note: "Trang không ghi combo. Gọi đúng tên món, đừng nói combo." });
  }
  const syllables = syllableCount(sceneDialogue);
  const preset = pack.requestedDuration ?? durationOf(pack);
  const floor = speechFloor(preset);
  if (syllables && syllables < floor.min - 5) {
    notes.push({ item: "Lời thoại", status: "warn", note: `Khoảng ${syllables} âm tiết, thấp hơn khung ~${floor.min}. Nếu còn thiếu lý do mua, thêm một lợi ích có trong dữ liệu.` });
  }
  const feedback = voiceFeedback(sceneDialogue.replaceAll("\n", " "), preset);
  if (price.speak !== "none") {
    const comboNote = comboMissingNote(sceneDialogue || spoken, detectPack(product, {
      skuName: price.selectedSku, skuIndex: pack.usePagePrice ? null : pack.selectedSkuIndex, usePagePrice: !!pack.usePagePrice,
    }));
    if (comboNote) feedback.notes.push(comboNote);
  }
  // v3.8.36: warn (never fail) when the listing states a size but the dialogue never says one.
  {
    const sizeSkuIndex = pack.usePagePrice ? (price.skuIndex ?? null) : (pack.selectedSkuIndex ?? price.skuIndex ?? null);
    const sizeNote = sizeMissingNote(sceneDialogue || spoken, detectProductSize(product, { skuName: price.selectedSku || "", skuIndex: sizeSkuIndex }));
    if (sizeNote) notes.push({ item: "Kích thước", status: "warn", note: sizeNote });
  }
  for (const note of feedback.notes) {
    if (note.startsWith("Còn chỗ")) continue;
    notes.push({ item: "Lời thoại", status: "warn", note });
  }
  if (namedPrice && !misleading) {
    notes.push({ item: "Giá", status: "warn", note: "Video có nhắc giá. Kiểm tra lại giá trên trang trước khi đăng." });
  }
  // Price hook: with a verified price and the auto / "Nhấn giá" opening, sentence 1 carries the price, once.
  if (pack.hookStrategy === "price" && price.speak !== "none" && (price.phrase || price.verified)) {
    const sentences = speechSentences(speech);
    const firstPrices = spokenPriceMentions(sentences[0] || "");
    if (!firstPrices.length) {
      notes.push({ item: "Hook", status: "warn", note: "Câu đầu chưa mở bằng giá (hook giá). Đưa cụm giá đã chọn vào câu đầu tiên." });
    }
    const laterPrices = spokenPriceMentions(sentences.slice(1).join(" "));
    if (firstPrices.length && laterPrices.length && !unitLine) {
      notes.push({ item: "Giá", status: "warn", note: "Giá đã mở ở câu đầu mà còn nhắc lại phía sau. Chỉ nói giá một lần ở câu đầu." });
    }
  }
  if (mentions.some((mention) => mention.kind === "above" && truthfulPriceMention(mention, real))) {
    notes.push({ item: "Hook", status: "warn", note: "Ngưỡng giá kiểu 'hơn…' có thể nghe rẻ hơn thực tế. Ưu tiên giá chính xác hoặc 'chưa tới' một mốc tròn gần." });
  }
  if (/giảm giá|rẻ nhất|sắp hết|chỉ hôm nay|deal sốc|voucher/i.test(spoken)) {
    notes.push({ item: "Giá", status: "fail", note: "Lời thoại bịa giảm giá, voucher, giá thấp nhất hoặc hạn khuyến mãi." });
  }
  if (!pack.usePagePrice && !price.selectedSku && card.priceShown && card.skus.some((sku) => sku.price && sku.price !== card.priceShown)) {
    notes.push({ item: "SKU", status: "warn", note: "Giá đang hiện khác giá một số loại. Không nói số tiền." });
  }
  for (const item of excludedFromListing(product)) {
    const escaped = String(item).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(escaped, "i").test(spoken)) continue;
    const denied = new RegExp(`không\\s+(?:kèm|bao\\s*gồm|có)[^\\n.]{0,80}${escaped}`, "i");
    if (!denied.test(spoken)) {
      notes.push({ item: "Phụ kiện", status: "fail", note: `Trang ghi không kèm ${item}, nhưng lời thoại nói như món đó có trong hộp.` });
    }
  }
  if (/^(?:đố .{1,24} |thử đoán )?(?:bên trong )?(?:có gì|là gì|gì ta)(?: đây| nè| ta| nào)?[.!?…]*$/iu.test((pack.hook || "").trim())) {
    notes.push({ item: "Hook", status: "warn", note: "Câu hỏi còn chung chung. Thử gọi tên món hoặc nhắc điều khách đang muốn biết." });
  }
  const firstScene = !proseOnly && (pack.scenes || []).find((scene) => Number(scene.start) <= 0.6);
  if (firstScene) {
    const seconds = Number(firstScene.end) - Number(firstScene.start);
    const chars = String(firstScene.dialogue || "").replace(/\s+/g, "").length;
    if (seconds > (preset === 30 ? 7 : 5.5) || (seconds > 0 && chars / seconds > 15)) {
      notes.push({ item: "Hook", status: "warn", note: "Rút gọn câu mở để người xem nghe rõ điểm đáng mua ngay đầu video." });
    }
    if (pack.hookStrategy === "quantity_price" && price.speak === "exact" &&
        !spokenPriceMentions(firstScene.dialogue).some((mention) => truthfulPriceMention(mention, real))) {
      notes.push({ item: "Hook", status: "warn", note: "Đã chọn mở bằng số lượng và giá nhưng cảnh đầu chưa nói giá đúng của loại này." });
    }
  }
  const repeatedEndings = sceneDialogue.match(/ghê\s*ha|xinh\s*nè|đẹp\s*ha|cưng\s*ghê|dịu\s*mắt\s*ha|có\s*duyên\s*ghê/gi) || [];
  if (/trang\s+(?:ghi|bảo|nói)|theo\s+trang/i.test(sceneDialogue)) {
    notes.push({ item: "Lời thoại", status: "warn", note: "Đừng nói trang ghi. Nói thẳng điểm bán: số lượng, mẫu, công dụng hoặc giá đã xác minh." });
  }
  if (/minh\s*họa|trong\s+ảnh|nhìn\s+ảnh/i.test(sceneDialogue)) {
    notes.push({ item: "Lời thoại", status: "warn", note: "Đừng mô tả ảnh minh họa. Nói điểm bán của chính sản phẩm." });
  }
  if (repeatedEndings.length >= 2) {
    notes.push({ item: "Lời thoại", status: "warn", note: "Nhiều cảnh lặp lời khen hoặc đuôi câu cảm thán. Mỗi cảnh cần thêm một giá trị mới." });
  }
  const staticScenes = (pack.scenes || []).filter((scene) =>
    /stationary|motionless|\blocked(?:-off)?\b|no\s+(?:further\s+)?(?:handling|movement)|leave\s+[^.]{0,50}\s+(?:still|stationary)/i
      .test(`${scene.visual || ""} ${scene.action || ""} ${scene.camera || ""}`)
  ).length;
  if (pack.promptVersion !== 7 && staticScenes >= 2) {
    notes.push({ item: "Chuyển động", status: "warn", note: "Nhiều cảnh giữ sản phẩm đứng yên. Thêm góc quay hoặc tương tác ngắn có ý nghĩa mà vẫn đúng vật lý." });
  }
  const teardown = `${pack.concept || ""}\n${(pack.scenes || []).map((scene) => scene.visual).join("\n")}`;
  if (/lắp lại|tháo ra|tách rời|tháo[^.\n]{0,40}lắp|lắp[^.\n]{0,40}tháo/i.test(teardown)) {
    notes.push({ item: "Concept", status: "warn", note: "Concept đang tháo lắp sản phẩm. Dễ sinh video sai thao tác." });
  }
  for (const scene of pack.scenes || []) {
    if (spokenTooLong(scene)) {
      notes.push({
        item: "Thời lượng",
        status: "warn",
        note: `Câu ${scene.start}–${scene.end}s dài hơn cảnh.`,
      });
    }
  }
  const mode = presenterMode(pack.format);
  const duration = durationOf(pack);
  const timelineNote = !proseOnly && timelineIssue(pack.scenes, duration);
  if (timelineNote) notes.push({ item: "Timeline", status: "fail", note: timelineNote });
  if (pack.caption && captionCopiesSpeech(pack.caption, sceneDialogue)) {
    notes.push({ item: "Caption", status: "warn", note: "Caption đang chép lời thoại. Viết 2–3 câu bài đăng, có một chi tiết cụ thể trên trang." });
  }
  if (pack.caption && captionIsFlat(pack.caption, card.name)) {
    notes.push({ item: "Caption", status: "warn", note: "Caption đang giống tên sản phẩm hoặc câu quảng cáo chung. Viết 2–3 câu nói, có một chi tiết cụ thể trên trang." });
  }
  if (preset <= 15 && (pack.scenes || []).length > 4) {
    notes.push({ item: "Nhịp dựng", status: "warn", note: "Video ngắn có nhiều cảnh; cân nhắc gộp các cảnh không thêm giá trị mới." });
  }
  if (mode === "none" && /mặt|khuôn mặt|áo dài|áo thun/i.test(`${pack.hook}\n${(pack.scenes || []).map((s) => s.visual).join("\n")}`)) {
    notes.push({ item: "Nhân vật", status: "warn", note: "Format không dùng mặt người nhưng hình mô tả có người dẫn." });
  }
  const repeats = findRepeats(pack, history, proseOnly);
  for (const hit of repeats) {
    notes.push({ item: "Trùng", status: "warn", note: hit });
  }
  if (!(pack.seenInImages || []).length) {
    notes.push({ item: "Ảnh", status: "warn", note: "Chưa có chi tiết quan sát từ ảnh." });
  }
  notes.push({
    item: "Video thật",
    status: "warn",
    note: "Chưa xem video render. Không đánh READY_TO_PUBLISH.",
  });
  return notes;
}

function tokens(text) {
  return new Set(
    String(text || "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2)
  );
}

function captionIsFlat(caption, title) {
  const body = String(caption || "").replace(/#[\p{L}\p{N}_]+/gu, "").trim();
  if (!body) return false;
  if (/^(?:bạn đang tìm|nếu bạn|đừng bỏ lỡ|không thể bỏ lỡ)\b/i.test(body)) return true;
  if (/mình đã mua|sale sốc|số lượng có hạn|giá sốc|deal hời/i.test(body)) return true;
  if (body.length < 28) return true;
  const left = body.toLowerCase();
  const right = String(title || "").trim().toLowerCase();
  if (!right) return false;
  return left === right || (right.includes(left) && left.length > 18) || (left.includes(right) && right.length > 18);
}

function captionCopiesSpeech(caption, speech) {
  const left = tokens(caption);
  const right = tokens(speech);
  if (left.size < 4 || !right.size) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / left.size >= 0.75;
}

function jaccard(a, b) {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

export function findRepeats(pack, history, proseOnly = false) {
  const fields = [
    ["hook", pack?.hook, 0.72],
    ["concept", pack?.concept, 0.62],
    ["lời thoại", dialogueOf(pack), 0.62],
    ["môi trường", pack?.environment, 0.72],
    ["góc quay", pack?.cameraNotes, 0.72],
    ["caption", pack?.caption, 0.72],
    ["CTA", proseOnly ? speechSentences(pack.voiceScript).at(-1) : (pack?.scenes || []).at?.(-1)?.dialogue || "", 0.8],
  ];
  const hits = [];
  for (const row of history || []) {
    const prev = {
      hook: row.hook,
      concept: row.concept,
      "lời thoại": row.dialogue,
      "môi trường": row.environment,
      "góc quay": row.camera,
      caption: row.caption,
      CTA: row.cta,
    };
    for (const [label, value, min] of fields) {
      const score = jaccard(value, prev[label]);
      if (score >= min) {
        hits.push(`Trùng ${label} với video ${row.variantId || row.productId || ""} (${Math.round(score * 100)}%). Đổi ý, không chỉ đổi từ.`);
      }
    }
  }
  return hits.slice(0, 4);
}

function timelineIssue(scenes, duration) {
  const rows = (scenes || [])
    .map((scene) => ({ start: Number(scene.start), end: Number(scene.end) }))
    .filter((scene) => Number.isFinite(scene.start) && Number.isFinite(scene.end))
    .sort((a, b) => a.start - b.start);
  if (!rows.length) return "Chưa có phân cảnh.";
  if (rows[0].start > 0.6) return "Timeline không bắt đầu từ đầu video.";
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].start > rows[i - 1].end + 0.6) return "Timeline có khoảng trống.";
    if (rows[i].start < rows[i - 1].end - 0.6) return "Timeline bị chồng thời gian.";
  }
  const end = rows[rows.length - 1].end;
  if (end < duration - 1) return `Timeline dừng ở ${end}s trong khi video đang chọn ${duration}s.`;
  if (end > duration + 1) return `Timeline kéo tới ${end}s trong khi video đang chọn ${duration}s.`;
  return "";
}

function audioDelivery(format) {
  if (format === "pov" || format === "product" || format === "hands" || format === "auto") {
    return "Use voice-over only. No lip synchronization.";
  }
  return "Use natural lip synchronization during presenter scenes and voiceover during product close-ups.";
}

function audioAmbient(environment) {
  const place = String(environment || "").toLowerCase();
  if (/\b(kitchen|stove|cooking|cookware)\b/.test(place)) {
    return "Use subtle realistic kitchen ambient sounds.";
  }
  if (/\b(paper|envelope|envelopes)\b/.test(place)) {
    return "Use subtle realistic paper-handling and indoor ambient sounds.";
  }
  return "Use subtle realistic ambient sounds appropriate to the environment.";
}

function audioSection(format, environment) {
  return [
    "One soft, warm Vietnamese woman, close to the mic. Gentle and soothing, a little low, unhurried, like a calm voice note. Not bright, not sharp, not an announcer. Dialogue and Voiceover are this same woman. Do not add a second narrator.",
    "",
    "Keep this same voice the whole video. Stay soft and close. Do not switch to a brighter or sharper voice for the opening.",
    "",
    "Maintain consistent voice throughout the entire video.",
    "",
    "Speak the exact Vietnamese dialogue specified in the video timeline.",
    "Start with the first spoken word immediately. Emphasize the key benefit, leave a small breath between ideas and finish the last line clearly before the final frame. Read each quoted line once. Never narrate visual directions.",
    "",
    audioDelivery(format),
    "",
    "Let narration flow naturally across visual scenes and camera cuts, maintaining rich and nearly continuous dialogue throughout the entire video.",
    "",
    audioAmbient(environment),
    "",
    "No background music.",
    "No additional dialogue.",
    "No exaggerated sound effects.",
  ].join("\n");
}

function priceComplianceLine(speak, selectedSku, shown) {
  if (speak === "soft" && pricePhrase(shown)) {
    return "- Preserve the quoted Vietnamese price phrase exactly as spoken in the timeline. Never insert digits, a second price, a discount or an on-screen price.";
  }
  if (speak === "exact") {
    return `- If the dialogue states a price, say ${shown || "the verified amount"} only. Do not add a price the dialogue left out. No other variant's price, discount, voucher, or on-screen price.`;
  }
  if (speak === "faithful") {
    return "- A spoken price must be the verified SKU amount or a truthful threshold checked against it. Recheck the live SKU price before posting. Do not invent a voucher or put the price on screen.";
  }
  return "- No price, discount, lowest price, scarcity, or promotion deadline.";
}

function stripInternal(text) {
  return String(text || "")
    .replace(/\b\d{15,}\b/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,])/g, "$1");
}

export function reviewMasterPrompt(text) {
  const notes = [];
  const body = String(text || "");
  if (body.startsWith("VIDEO OBJECTIVE")) {
    if (!universalSections(body)) notes.push({ item: "Cấu trúc", status: "fail", note: "V7 cần đủ 9 mục theo thứ tự." });
    if (/\b\d{15,}\b/.test(body)) notes.push({ item: "Dữ liệu", status: "fail", note: "Prompt video còn mã sản phẩm." });
    return notes;
  }
  const creative = /^Create a complete \d+-second vertical 9:16/.test(body);
  const sections = body.match(/### \d+\. /g) || [];
  if (creative ? !hasCreativeSections(body) : sections.length !== 8) {
    notes.push({ item: "Cấu trúc", status: "fail", note: "Master Prompt phải có đúng 8 mục." });
  }
  if ((body.match(/vertical 9:16 (?:Vietnamese )?TikTok Shop affiliate video/g) || []).length > 1) {
    notes.push({ item: "Trùng", status: "fail", note: "Master Prompt bị viết hai lần." });
  }
  if (/\b\d{15,}\b/.test(body)) {
    notes.push({ item: "Dữ liệu", status: "fail", note: "Prompt video còn mã sản phẩm." });
  }
  if (/Voice script:|Caption để đăng/i.test(body)) {
    notes.push({ item: "Tách nội dung", status: "fail", note: "Caption hoặc voice script đang nằm trong prompt video." });
  }
  if (/connected clips|platform duration limit|assemble them/i.test(body)) {
    notes.push({ item: "Cấu trúc", status: "fail", note: "Master Prompt phải là một video, không tách clip." });
  }
  if (!creative && !/^Create one complete (?:15|30)-second/.test(body)) {
    notes.push({ item: "Cấu trúc", status: "fail", note: "Câu mở phải là một video 15 hoặc 30 giây, tạo một lần." });
  }
  const directions = body
    .replace(/^Create a complete \d+-second vertical 9:16 .*$/gm, "")
    .replace(/^(?:Product|Appearance lock|Selected SKU|Not in the box):.*$/gm, "")
    .replace(/^Dialogue:.*$/gm, "")
    .replace(/^Vietnamese (?:dialogue|voiceover):\s*$/gim, "")
    .replace(/^"[^"\n]*"\s*$/gm, "");
  const marks = directions.match(/[ăâêôơưđáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/gi) || [];
  if (marks.length > 8) {
    notes.push({ item: "Ngôn ngữ", status: "warn", note: "Chỉ dẫn video còn tiếng Việt. Chỉ lời thoại được viết bằng tiếng Việt." });
  }
  return notes;
}

const BEAT_NAMES = [
  [0, 4, "Attention-grabbing hook"],
  [4, 9, "Product introduction"],
  [9, 15, "Product details"],
  [15, 21, "Practical interaction"],
  [21, 26, "Everyday convenience"],
  [26, 30, "Call to action"],
];

function beatName(scene) {
  const given = String(scene?.beat || "").trim();
  if (given && !hasVietnamese(given)) return given;
  const start = Number(scene?.start);
  const end = Number(scene?.end);
  const hit = BEAT_NAMES.find(([from, to]) => Math.abs(start - from) < 0.6 && Math.abs(end - to) < 0.6);
  if (hit) return hit[2];
  if (end >= 26) return "Call to action";
  return "Product moment";
}

function sceneProse(scene) {
  return String(scene?.visual || "")
    .replace(/^\s*(?:Shot|Action|Camera|Objective):\s*/gim, "")
    .trim();
}

function timelineBlock(scenes) {
  return (scenes || []).map((scene, index) => {
    const line = String(scene?.dialogue || "").trim().replace(/^"+|"+$/g, "");
    const spoken = scene?.spoken === "voiceover" ? "Vietnamese voiceover:" : "Vietnamese dialogue:";
    return [
      `**${scene.start}–${scene.end} seconds — ${index > 0 && index === scenes.length - 1 ? "Call to action" : index === 0 ? "Attention-grabbing hook" : beatName(scene)}**`,
      "",
      sceneProse(scene) || "Show the product clearly.",
      "",
      spoken,
      "",
      `"${line}"`,
    ].filter((row, index, rows) => row !== "" || rows[index - 1] !== "").join("\n");
  }).join("\n\n");
}

function physicalSection(rules) {
  const must = [];
  const banned = [];
  for (const raw of rules || []) {
    const line = String(raw || "").replace(/^[-*]\s*/, "").trim();
    if (!line) continue;
    if (/^forbidden:/i.test(line)) banned.push(line.replace(/^forbidden:\s*/i, ""));
    else must.push(line);
  }
  const sharedMust = [
    "Maintain realistic human hand anatomy.",
    "Preserve the original product size and proportions.",
    "Use clean hard cuts between different scenes.",
  ];
  const sharedBanned = [
    "Hands penetrating the product.",
    "Product deformation or morphing.",
    "Inventing unseen product components.",
  ];
  const have = [...must, ...banned].join("\n").toLowerCase();
  for (const line of sharedMust) {
    if (!have.includes(line.toLowerCase().replace(/\.$/, ""))) must.push(line);
  }
  for (const line of sharedBanned) {
    if (!have.includes(line.toLowerCase().replace(/\.$/, ""))) banned.push(line);
  }
  return [
    (must.length ? must : ["Keep this product solid, supported, and unchanged."]).map((line) => `- ${line}`).join("\n"),
    "",
    "STRICTLY FORBIDDEN:",
    "",
    banned.map((line) => `- ${line}`).join("\n"),
    "",
    "If an interaction cannot be generated accurately, replace it with a safe product close-up, finished-use still, or natural presenter hold — never force a complex demo.",
  ].join("\n");
}

const SHARED_COMPLIANCE = [
  "No fake customer testimonials.",
  "No false personal experience.",
  "No false urgency.",
  "No misleading product demonstrations.",
  "No generated subtitles.",
  "No promotional text overlays.",
  "No added watermarks.",
];

function complianceNotes(pack) {
  const specific = (pack?.compliance || [])
    .map((row) => String(row?.note || row?.item || "").trim())
    .filter((line) => line && !/^(pass|warn|fail)$/i.test(line))
    .map((line) => (line.startsWith("-") ? line : `- ${line}`));
  const have = specific.join("\n").toLowerCase();
  const shared = SHARED_COMPLIANCE
    .filter((line) => !have.includes(line.toLowerCase().replace(/\.$/, "")))
    .map((line) => `- ${line}`);
  return [...specific, ...shared];
}

function cameraSection() {
  return [
    "Product Showcase UGC camera — product accuracy first:",
    "",
    "- Beauty heroes and detail close-ups of parts, markings and finished-use states.",
    "- Gentle push-ins, micro-pans and angle changes between beats so it does not feel like a photo slideshow.",
    "- When speech mentions use or results, cut to the matching finished state — do not film the full handling process.",
    "- Short presenter-with-product holds are fine; then return to the product.",
    "- Natural hard cuts between shots.",
    "",
    "The setting stays behind the product. Do not spend a shot on the room.",
    "",
    "Avoid complex multi-step demos, repetitive zooming, excessive cinematic effects and unnatural transitions.",
  ].join("\n");
}

function environmentBlock(text) {
  const place = String(text || "")
    .replace(/Maintain the same environment, lighting and product placement throughout the video\.?/gi, "")
    .trim();
  return [
    place || "Authentic Vietnamese home lifestyle setting that fits the product, soft natural daylight.",
    "",
    "Within THIS video keep the same room, light direction and product placement from first to last frame.",
    "Across different videos, sets, outfits and light mood may change — never change the character's face identity.",
    "Keep the product large and readable. Background supports the story; do not tour the room or hide the product.",
  ].join("\n");
}

const FACELESS_MARKERS = /Do not generate a spokesperson face|No on-camera presenter|Do not attach a character photo|No person and no hands|Hands-only UGC/i;

const PRESENTER_CHARACTER_V7 = [
  "Keep the same face, hair, skin texture and proportions as the uploaded character reference.",
  "Do not copy the clothing from the character photo. For this video she wears a different simple everyday outfit that fits the setting.",
  "For Dialogue, show the same presenter speaking while holding or presenting the product so it stays fully visible. For Voiceover, her voice continues; she may keep holding it or the product may be shown alone.",
  PRESENTER_PRESENCE_RULE,
].join("\n");

/**
 * Called only when a character photo is attached to Grok. Rewrites faceless wording
 * ("No person and no hands", "Hands-only UGC", "No on-camera presenter"...) into presenter wording,
 * for both V6 (### headings) and V7 (plain headings) prompts, including ChatGPT Web drafts.
 */
export function ensureOnCameraCharacter(masterPrompt) {
  let text = String(masterPrompt || "");
  if (!FACELESS_MARKERS.test(text)) return text;
  const block = faceCharacter("");
  if (/### 2\. CHARACTER LOCK/.test(text) && /### 3\. ENVIRONMENT/.test(text)) {
    text = text.replace(
      /### 2\. CHARACTER LOCK\n[\s\S]*?\n### 3\. ENVIRONMENT/,
      "### 2. CHARACTER LOCK\n" + block + "\n\n### 3. ENVIRONMENT"
    );
  }
  // V7: replace the CHARACTER section body when it is faceless.
  const v7 = text.match(/(\nCHARACTER\n)([\s\S]*?)(\n+ENVIRONMENT\n)/);
  if (v7 && FACELESS_MARKERS.test(v7[2])) {
    text = text.replace(v7[0], () => v7[1] + PRESENTER_CHARACTER_V7 + v7[3]);
    // Scenes were planned as faceless voice-over; let the presenter speak the opening and closing lines.
    const story = text.match(/(\nVIDEO STORY\n)([\s\S]*?)(\n+CAMERA AND VISUAL STYLE\n)/);
    if (story && !/^Dialogue:/m.test(story[2])) {
      const chunks = story[2].split(/\n\n(?=\d+(?:[.,]\d+)?\s*[–-]\s*\d+)/);
      const idx = chunks.map((c, i) => (/^Voiceover:/m.test(c) ? i : -1)).filter((i) => i >= 0);
      if (idx.length) {
        const pick = new Set([idx[0], idx[idx.length - 1]]);
        const next = chunks.map((c, i) => {
          if (!pick.has(i)) return c;
          let out = c.replace(/^Voiceover:/m, "Dialogue:");
          if (!/presenter/i.test(out)) {
            const lines = out.split("\n");
            const at = lines.findIndex((l) => /^Dialogue:/.test(l));
            if (at > 0) {
              const before = lines[at - 1] === "" ? at - 1 : at;
              lines.splice(before, 0, "", "The presenter holds and presents the product.");
              out = lines.join("\n");
            }
          }
          return out;
        });
        text = text.replace(story[0], () => story[1] + next.join("\n\n") + story[3]);
      }
    }
  }
  // Any remaining faceless instruction lines elsewhere (never quoted speech).
  text = text
    .split("\n")
    .filter((line) => /^\s*"/.test(line) || !FACELESS_MARKERS.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return text.replaceAll(
    "Use voice-over only. No lip synchronization.",
    "Use natural lip synchronization during presenter scenes and voiceover during product close-ups."
  );
}

/**
 * v3.1.3: append video-quality rules right before sending to Grok / Muse (idempotent).
 * Covers ChatGPT Web drafts, which are written outside the local renderer.
 */
export function applyVideoQualityRules(masterPrompt) {
  let text = upgradeProductUnitLock(String(masterPrompt || ""));
  if (!text.trim()) return text;
  // Creative prompts already carry their own product and continuity instructions.
  // Never reintroduce the legacy shot count or obligatory opening pose at send time.
  if (hasCreativeSections(text)) {
    const direction = text.match(/^[#* \t]*CREATIVE DIRECTION[*: \t]*\r?\n([\s\S]*?)^[#* \t]*CHARACTER[*: \t]*\r?$/im)?.[1];
    if (/\bcreative freedom\b|choose the shots freely/i.test(direction || "")) {
      // V7 already embeds SPEECH_FILL in the voice block. Patch only V7 sends that missed it.
      // Leave V6 creative samples verbatim — they have no VIDEO OBJECTIVE heading.
      const v7 = /^[#* \t]*VIDEO OBJECTIVE\b/im.test(text);
      if (!v7) return text;
      if (!text.includes(SPEECH_FILL_RULE)) text = text.replace(/\s+$/, "") + "\n" + SPEECH_FILL_RULE;
      if (/Create a complete 15-second vertical/i.test(text) && !/Part \d+ of \d+/.test(text)
          && !text.includes(GROK_15S_PACE_RULE)) {
        text = text.replace(/\s+$/, "") + "\n" + GROK_15S_PACE_RULE;
      }
      return text;
    }
  }
  const character = (text.match(/\nCHARACTER\n([\s\S]*?)\n+ENVIRONMENT\n/) || [])[1] || "";
  const facelessProduct = /No person and no hands/i.test(character);
  const hands = /Hands-only UGC|Faceless POV|No on-camera presenter/i.test(character);
  const singleShot = text.includes(SINGLE_SHOT_RULE) || /SINGLE CONTINUOUS \d+-SECOND SHOT \(Part [123] of 3/.test(text);
  const handsOnlyCloseup = /SINGLE CONTINUOUS \d+-SECOND SHOT \(Part 2 of 3/.test(text);
  const add = [];
  if (!facelessProduct && !handsOnlyCloseup && !text.includes(PRESENTER_PRESENCE_RULE) && !text.includes(HANDS_PRESENCE_RULE)) {
    add.push(hands ? HANDS_PRESENCE_RULE : PRESENTER_PRESENCE_RULE);
  }
  // v3.1.4: upgrade the old 4–7 shot wording from v3.1.3 prompts in place.
  if (text.includes(LEGACY_MULTI_SHOT_RULE_V313)) text = text.replaceAll(LEGACY_MULTI_SHOT_RULE_V313, MULTI_SHOT_RULE);
  const presenterHere = !facelessProduct && !hands && !handsOnlyCloseup;
  // v3.2.0: a split 15s part is ONE continuous shot — never add the 3–4 shot / cuts rule to it.
  if (singleShot) {
    // 10s parts keep their own part rule; 15s parts use the 15s single-shot rule.
    const own = (text.match(/SINGLE CONTINUOUS \d+-SECOND SHOT \(Part [123] of 3[^\n]*/) || [SINGLE_SHOT_RULE])[0];
    text = text.replaceAll(MULTI_SHOT_RULE, own).replaceAll(LEGACY_MULTI_SHOT_RULE_V313, own);
  }
  for (const rule of [MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE, SPEECH_FILL_RULE, ...V314_STABILITY_RULES]) {
    if (rule === SILENT_PRESENTER_RULE && !presenterHere) continue;
    if (rule === MULTI_SHOT_RULE && singleShot) continue;
    if (rule === NO_MICRO_DETAIL_RULE && singleShot
        && text.includes(rule.replace(/locked identically across every shot/g, "locked identically throughout this shot"))) continue;
    if (!text.includes(rule)) add.push(rule);
  }
  if (singleShot && !text.includes(SINGLE_SHOT_RULE) && !/SINGLE CONTINUOUS \d+-SECOND SHOT \(Part [123] of 3/.test(text)) add.push(SINGLE_SHOT_RULE);
  if (/Create a complete 15-second vertical/i.test(text) && !/Part \d+ of \d+/.test(text)
      && !text.includes(GROK_15S_PACE_RULE) && !add.includes(GROK_15S_PACE_RULE)) {
    add.push(GROK_15S_PACE_RULE);
  }
  if (singleShot) {
    // Split single-shot parts: say "this shot" instead of "every shot".
    text = text.replace(/locked identically across every shot/g, "locked identically throughout this shot");
    for (let i = 0; i < add.length; i += 1) add[i] = add[i].replace(/locked identically across every shot/g, "locked identically throughout this shot");
  }
  if (!add.length) return text;
  return text.replace(/\s+$/, "") + "\n\n" + add.join("\n");
}

function faceCharacter(outfit) {
  const wear = String(outfit || "").trim().replace(/^she wears\s+/i, "").replace(/\.$/, "");
  const outfitLine = wear && !hasVietnamese(wear)
    ? `She wears ${wear}.`
    : "She wears a simple everyday outfit that fits this video's setting.";
  return [
    "Use the uploaded female character reference (Min).",
    "",
    "Maintain the same facial identity, hairstyle, natural skin texture and body proportions as the uploaded reference throughout the video.",
    "Outfit, light mood and camera angle may differ from other videos — face identity must not change.",
    "",
    outfitLine,
    "",
    "Natural makeup, friendly expressions, realistic hand movements and an approachable personality.",
    "",
    "She presents the product naturally without claiming personal experience or pretending to be a verified customer.",
  ].join("\n");
}

function hasVietnamese(text) {
  return /[ăâêôơưđáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(String(text || ""));
}

export function renderMasterPrompt(pack, settings = {}) {
  if (pack?.promptVersion === 7) {
    return renderUniversal(pack);
  }
  const format = pack?.format || settings.format || "hybrid";
  const mode = presenterMode(format);
  const requested = resolveVideoDuration(settings.duration ?? pack?.duration, pack?.durationSec);
  const covered = sceneSpan(pack?.scenes);
  const duration = (covered === 15 || covered === 30) && Math.abs(covered - requested) > 1 ? covered : requested;
  const lowMotion30 = duration === 30 && pack?.lowMotion30 === true;
  const timeline = timelineBlock(pack?.scenes || []);
  const character = mode === "none"
    ? format === "product"
      ? "No person and no hands. Do not generate a spokesperson face. No lip-sync. Voice-over only."
      : format === "hands"
        ? [
          "Hands-only UGC. No face, no head, no full body, no presenter identity.",
          "Show only natural young female hands and forearms when needed to hold, rotate or present the product.",
          "Keep the product centered and large in every shot.",
          "Voice-over only. No lip-sync. Do not attach a character face photo.",
        ].join("\n\n")
        : "No on-camera presenter. Do not generate a spokesperson face. Hands may enter only for a useful product action, then leave. Voice-over only. No lip-sync. Do not attach a character photo."
    : [faceCharacter(pack?.outfit), settings.characterLock || pack?.characterLock].filter(Boolean).join("\n\n");
  const identityText = stripInternal(pack?.productIdentityLock || "")
    || `Product: ${pack?.productName || "the selected product"}.\n\nLock the visible shape, color, parts, texture and proportions to the uploaded photos. Describe geometry and part relationships, not a generic keep-unchanged line.`;
  const identityExtras = [];
  // Avoid duplicating lines already present in assembleLocalPack's productIdentityLock.
  if (!/sole authority|strict visual reference|sole (visual )?reference/i.test(identityText)) {
    identityExtras.push("Treat the uploaded product reference images as strict visual references, not creative inspiration. Use them as the sole authority for appearance.");
  }
  if (!/keep the same product|maintain exactly the same product|never redesign/i.test(identityText)) {
    identityExtras.push("Maintain exactly the same product throughout the entire video. Never redesign, reinterpret, replace, or combine different variants.");
  }
  if (!/staging props|promotional graphics|vouchers|gift art/i.test(identityText)) {
    identityExtras.push("Ignore promotional graphics, vouchers, prices, gift art and staging props that are not the selected SKU.");
  }
  const skuLabel = appearanceSkuLabel(pack?.selectedSkuName);
  if (skuLabel && !/appearance lock:/i.test(identityText)) {
    identityExtras.push(pack.usePagePrice
      ? `Appearance lock: ${skuLabel}. This is the product on the page. Do not ask the viewer to choose another version.`
      : `Selected SKU: ${skuLabel}. Show only this variant and count in every shot. Do not mix in other bundle sizes.`);
  } else if (!skuLabel && pack?.usePagePrice && !/appearance lock:/i.test(identityText)) {
    identityExtras.push("Appearance lock: the product shown on the listing page (match the uploaded photos). Do not ask the viewer to choose another version.");
  }
  const missing = (Array.isArray(pack?.notIncluded) ? pack.notIncluded : []).map((item) => String(item || "").trim()).filter(Boolean);
  if (missing.length) {
    identityExtras.push(`Not in the box: ${missing.join(", ")}. These are not included accessories. A surface under the product in a reference photo is not part of the set.`);
  }
  const identity = [identityText, ...identityExtras].filter(Boolean).join("\n\n");
  if (duration === 15 && pack.promptVersion === 6) {
    return renderCreative(pack, {
      character, identity,
      priceRule: priceComplianceLine(settings.priceSpeak || pack.priceSpeak, pack.selectedSkuName, pack.selectedSkuPrice),
      delivery: audioDelivery(format),
      ambient: audioAmbient(pack.environment),
    });
  }
  const rules = (pack?.physicalRules || []).filter(Boolean);
  if (missing.length) rules.push(`FORBIDDEN: Showing ${missing.join(", ")} as items included with the product.`);
  return stripInternal([
    `Create one complete ${duration}-second vertical 9:16 TikTok Shop affiliate video for the Vietnamese market in a single generation.`,
    lowMotion30 ? "STYLE: Product-first smartphone UGC. Keep the item stationary; vary framing between shots." : format === "hands"
      ? "STYLE: Hands-only Product Showcase UGC. Fixed background, product-centered framing, natural female hands only, simple holds and slow rotates, detail close-ups, realistic smartphone footage. Prefer finished-use states over complex demos. No face."
      : "STYLE: Product Showcase UGC — accurate product heroes, detail close-ups, gentle camera motion, realistic smartphone footage. Prefer finished-use / result states over multi-step demos. Presenter may hold or gesture simply.",
    "Product appearance accuracy always outranks action complexity. Prefer clear product showcase over risky physical demos.",
    "",
    "### 1. PRODUCT IDENTITY LOCK",
    identity,
    "",
    "### 2. CHARACTER LOCK",
    character,
    "",
    "### 3. ENVIRONMENT",
    lowMotion30 ? [pack?.environment, "Use two framings or corners of the same set with consistent light. A different setup starts after a hard cut; never walk from one to the other on camera."].filter(Boolean).join("\n\n") : environmentBlock(pack?.environment),
    "",
    "### 4. VIDEO TIMELINE",
    timeline || "(no scenes)",
    "",
    "### 5. PHYSICAL REALISM LOCK",
    lowMotion30 ? [LOW_MOTION_30, "No invented logos, parts, duplicate products or simulated results.", ...rules.filter((line) => /^\s*FORBIDDEN:/i.test(line))].join("\n") : physicalSection(rules),
    "",
    "### 6. CAMERA AND EDITING",
    lowMotion30 ? "Hard cuts: product hero, detail close-ups, steady closing hero. Use static framing or a tiny camera move. No pans through the room, morphs or walking transitions." : cameraSection(),
    "",
    "### 7. AUDIO",
    audioSection(format, pack?.environment),
    "",
    "### 8. CONTENT COMPLIANCE",
    priceComplianceLine(settings.priceSpeak || pack?.priceSpeak, pack?.selectedSkuName, pack?.selectedSkuPrice),
    ...complianceNotes(pack),
    "",
    `Deliver one complete, professionally edited ${duration}-second vertical TikTok Shop affiliate video with natural Vietnamese dialogue, consistent character identity, accurate product appearance and realistic physical behavior.`,
  ].join("\n"));
}

export function safeApiError(message) {
  return String(message || "GPT lỗi")
    .replace(/sk-[A-Za-z0-9_\-]+/g, "sk-…")
    .slice(0, 240);
}
