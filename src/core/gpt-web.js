/** Instruction dropped into the ChatGPT composer. No network. */

import { bundleUnitLine, pricePhrase as phraseForPrice, softPriceInstruction, soldPhrase } from "./voice-price.js";
import { detectPack, comboPriceInstruction } from "./combo-pack.js";
import { writerEvidence } from "./sales-evidence.js";
import { speechTarget, voiceWritingGuide } from "./sales-voice.js";
import { buildAffiliateBrief } from "./product-parser.js";
import { excludedFromListing, productCard, voiceExamplesBlock } from "./content-engine.js";
import { actionWebInstructions, baseWebInstructions, legacyWebInstructions, PRESENTER_GOALS, previousWebInstructions, visibilityWebInstructions, v383WebInstructions, webInstructions } from "./universal.js";

export const DEFAULT_CHATGPT_PROJECT =
  "https://chatgpt.com/g/g-p-6b14c5b4c6c88191bb407ccb661140c3-tiktok-affiliate-studio";

/** Normalize a ChatGPT / GPT Project URL (g/g-p-…, project, chat). Empty if not ChatGPT. */
export function chatgptProjectUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const withProtocol = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withProtocol);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "chatgpt.com" && host !== "chat.openai.com") return "";
    url.protocol = "https:";
    url.hostname = host === "chat.openai.com" ? "chatgpt.com" : host;
    url.hash = "";
    return url.toString().replace(/\/$/, "") || "https://chatgpt.com";
  } catch {
    return "";
  }
}

/** Keep 3–6 distinct product images; drop exact URL duplicates. */
export function uniqueImageUrls(urls, max = 6) {
  const out = [];
  const seen = new Set();
  for (const url of urls || []) {
    const key = String(url || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= max) break;
  }
  return out;
}

export const NARRATION_FLOW = "Let narration flow naturally across visual scenes and camera cuts, maintaining rich and nearly continuous dialogue throughout the entire video.";
const SCENE_BOUND_SPEECH = "Maintain natural speaking speed and complete every sentence within its assigned scene.";
const SELLER_VOICE = "Prioritize persuasive, product-focused narration. Directly communicate the product's strongest selling points and reasons to buy in natural Vietnamese. Do not explain obvious product usage or invent unnecessary everyday scenarios. Use storytelling only when it genuinely increases the product's commercial appeal. Make the narration sound like an enthusiastic TikTok Shop affiliate creator selling a product, not someone explaining how to use it.";

const SELLING_DIRECTION = `Prioritize the product's strongest commercial selling points and practical customer benefits.

Build the creative concept around why customers would want to buy the product, rather than focusing excessively on a single minor feature.

${SELLER_VOICE}

Every second of the video should contribute to product appeal, customer interest, or purchase motivation.`;

const RETIRED_LINES = [
  /[^\n.]*naturally connect product features to everyday problems[^\n.]*/gi,
  /[^\n.]*focus primarily on storytelling progression[^\n.]*/gi,
  /[^\n.]*show the product in realistic everyday use[^\n.]*/gi,
  /[^\n.]*everyday usefulness whenever relevant[^\n.]*/gi,
];

export function tuneSystemPrompt(text) {
  let next = String(text || "");
  if (!next.trim()) return next;
  if (next.includes(SCENE_BOUND_SPEECH)) next = next.replaceAll(SCENE_BOUND_SPEECH, NARRATION_FLOW);
  // Recognize earlier stock targets without rewriting arbitrary custom ranges.
  const { min, max } = speechTarget(15);
  next = next.replace(/(15 (?:seconds?:\s*(?:approximately )?|giây:\s*(?:khoảng\s*)?))(?:55[–-](?:70|65)|50[–-]65|52[–-]60|62[–-]70)/gi,
    (_, prefix) => prefix + min + "–" + max);
  if (/^### CREATIVE DIRECTION\s*$/m.test(next) && !next.includes("strongest commercial selling points")) {
    next = next.replace(/^### CREATIVE DIRECTION\s*$/m, `### CREATIVE DIRECTION\n\n${SELLING_DIRECTION}`);
  }
  let retired = false;
  for (const pattern of RETIRED_LINES) {
    pattern.lastIndex = 0;
    if (pattern.test(next)) retired = true;
    pattern.lastIndex = 0;
    next = next.replace(pattern, "");
  }
  next = next.replace(/[ ]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (retired && !next.includes("Do not explain obvious product usage")) {
    next = /^### CREATIVE DIRECTION\s*$/m.test(next)
      ? next.replace(/^### CREATIVE DIRECTION\s*$/m, `### CREATIVE DIRECTION\n\n${SELLER_VOICE}`)
      : `${SELLER_VOICE}\n\n${next}`;
  }
  return next;
}

export const DEFAULT_GPT_WEB_SYSTEM = webInstructions(30);

function creativeCharacter(videoStyle, characterLabel) {
  if (videoStyle === "product") return "Product Focus. No person and no hands. Voice-over only.";
  if (videoStyle === "hands") return "Hands-only UGC. Only hands and forearms. No face. Voice-over only.";
  if (videoStyle === "pov" || (!videoStyle && !characterLabel) || /không lộ mặt|no on-camera|không tạo mặt/i.test(characterLabel || "")) {
    return "Faceless POV. No on-camera presenter. Voice-over only.";
  }
  return "Use the uploaded character reference supplied to Grok. Preserve facial identity and let the presenter interact naturally when relevant.";
}

function preferences({environment, outfit, voiceStyle, voiceSamples, videoStyle, characterLabel, characterLock, duration}) {
  const role = creativeCharacter(videoStyle, characterLabel);
  const face = !role.includes("Voice-over only");
  const presence = face
    ? "Use the uploaded character reference supplied to Grok. Preserve facial identity. " + PRESENTER_GOALS
    : role;
  return [presence,
    environment && "Chosen setting: " + clip(environment, 600),
    face && outfit && "Chosen outfit: " + clip(outfit, 300),
    face && characterLock && "Character lock: " + clip(characterLock, 1200),
    voiceStyle && "Voice preferences: " + clip(voiceStyle, 1200),
    voiceExamplesBlock(voiceSamples)].filter(Boolean).join("\n");
}

function clip(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function buildProductAnalysis({ product, imageCount: _imageCount, selectedCount: _selectedCount, priceMode, skuName, skuPrice, pricePhrase, duration } = {}) {
  const p = product || {};
  const brief = buildAffiliateBrief(p);
  const card = productCard(p, skuName, writerEvidence(p, skuName));
  const seconds = Number(duration) === 15 ? 15 : Number(duration) === 30 ? 30 : 0;
  const price = clip(p.priceDisplay || p.price, 40);
  const origin = clip(p.priceOriginal, 40);
  const rating = p.reviewCount ? `${p.rating || "—"} (${p.reviewCount})` : clip(p.rating, 40);
  const shop = [...new Set([p.brand, p.seller].map((value) => value?.trim()).filter(Boolean))].join(" · ");
  const verifiedPrice = clip(skuPrice, 40);
  const selectedName = clip(skuName, 80);
  const mode = priceMode || "auto";
  const lines = [`Tên: ${clip(card.name, 240) || "(không có)"}`];
  if (seconds === 30) {
    lines.push("Thời lượng theo lời thoại, có thể ngắn hoặc dài hơn 30 giây.");
  } else if (seconds === 15) {
    const { min, max } = speechTarget(seconds);
    lines.push(`Duration: ${seconds} seconds`);
    lines.push(`Speech: ${min}–${max} tiếng (ưu tiên đọc tự nhiên, không thêm câu rỗng)`);
  }
  if (shop) lines.push(`Shop: ${clip(shop, 160)}`);
  if (price) lines.push(`Giá trên trang: ${price}${origin ? ` · gốc ${origin}` : ""}`);
  if (p.sold) lines.push(`Đã bán: ${clip(p.sold, 60)}`);
  const sales = soldPhrase(p.sold);
  if (sales) lines.push(`Có thể nói “${sales}” cho cả trang sản phẩm. Không suy ra số khách, chất lượng hay đánh giá.`);
  if (rating) lines.push(`Đánh giá: ${clip(rating, 40)}`);
  lines.push("Ảnh đính kèm làm chuẩn hình dáng, màu và chi tiết. Chỉ dùng 3–6 ảnh khác nhau, không trùng.");
  if (selectedName) {
    lines.push(`SKU khóa: ${selectedName}. Chỉ đúng phân loại này. Không đổi sang bản khác.`);
  } else {
    lines.push("SKU: chưa chọn phân loại cụ thể (Sản phẩm gốc trên trang). Chỉ dùng đặc điểm chung đã xác nhận trên trang và trong ảnh đính kèm. Không tự khẳng định một combo họa tiết hay mẫu cụ thể.");
  }
  const skus = Array.isArray(p.skus) ? p.skus.slice(0, 8) : [];
  if (skus.length > 1) {
    lines.push("Các phân loại trên trang (chỉ để đối chiếu, không bán lẫn):");
    for (const sku of skus) {
      lines.push(`- ${clip(sku.name, 80) || "SKU"}: ${clip(sku.price, 40) || "(chưa có giá)"}`);
    }
  } else if (skus.length === 1 && !selectedName) {
    lines.push(`Loại: ${clip(skus[0].name, 80) || "SKU"}${skus[0].price ? ` · ${clip(skus[0].price, 40)}` : ""}`);
  }
  if (card.mainPoints?.length) {
    lines.push("", "Điểm chính (hook và giữa bài)", ...card.mainPoints.map(({ text }) => `• ${text}`));
  } else {
    if (card.voiceLines.length) lines.push("", "Chi tiết trong tên sản phẩm", ...card.voiceLines.map((line) => `• ${line}`));
    if (card.points.length) lines.push("", "Thông tin shop cung cấp, chưa xác minh độc lập", ...card.points.map(({ text }) => `• ${text}`));
  }
  if (card.sidePoints?.length) {
    lines.push("", "Tính năng phụ (nhắc tối đa một nhịp, không mở bài)", ...card.sidePoints.map(({ text }) => `• ${text}`));
  }
  if (card.cautions.length) lines.push("", "Chi tiết cần tránh", ...card.cautions);
  if (brief.hashtags?.length) lines.push("", "Hashtag:", brief.hashtags.join(" "));
  if (!card.name && !card.points.length) {
    lines.push("", "Trang không có mô tả dùng được. Chỉ mô tả thứ nhìn thấy trong ảnh.");
  }
  const absent = excludedFromListing(p);
  if (absent.length) lines.push("", "Không có trong hộp:", ...absent.map((item) => `• ${item}`), "Ảnh có mặt bàn hoặc mặt bếp chỉ là chỗ đặt món, không phải phụ kiện bán kèm.");
  lines.push("", "Giá trong thoại:");
  if (mode === "no_price") lines.push("Không nói giá.");
  else if (mode === "soft_price") lines.push(softPriceInstruction(pricePhrase ?? phraseForPrice(verifiedPrice)));
  else if (verifiedPrice) lines.push(`Nếu nói giá, chỉ nói đúng ${verifiedPrice}${selectedName ? ` của loại ${selectedName}` : ""}. Không nói giá gạch ngang. Không đổi thành kiểu hơn một trăm nghìn hay mấy k.`);
  else if (mode === "exact_price") lines.push("Người dùng muốn nói giá nhưng chưa có số đã kiểm tra. Không bịa số.");
  else lines.push("Chỉ nói giá khi mọi loại cùng một giá và khớp giá đang hiện. Nếu không khớp, không nói giá.");
  return lines.join("\n");
}

// The web template assumes product images only. The API has its own JSON and presenter instructions.
export function apiSystemPrompt(text, duration, hasCharacter) {
  const custom = customPreferences(text);
  // Strip only the web output scaffolding from the API copy, retaining the user's creative directions.
  const adapted = adaptWebRules(custom, duration, hasCharacter)
    .replace(/^### VIETNAMESE DIALOGUE AND NARRATION[^\n]*\n[\s\S]*?(?=^### |(?![\s\S]))/im, "")
    .replace(/^Target dialogue density:\s*\n(?:[ \t]*-\s*\d+ seconds?:[^\n]*\n?)+/gim, "")
    .replace(/^If the requested duration exceeds the single-generation limit,[^\n]*/gim, "")
    .replace(/^### OUTPUT FORMAT\s+Return only one complete Master Prompt V5\.[\s\S]*?(?=^### 1\. PRODUCT IDENTITY LOCK)/im, "")
    .replace(/^\s*\.\s*$/gm, "")
    .replace(/^\.\s+(?=[A-Z])/gm, "")
    .replace(/\n{3,}/g, "\n\n").trim();
  return adapted;
}

export function adaptWebRules(text, duration) {
  const value = String(text || "").trim();
  const stock = stockInstructions.find(block => value.includes(block));
  return (stock ? value.replace(stock, webInstructions(duration)) : value)
    .replace(/Một video đủ (?:15|30) giây/g, Number(duration) === 15 ? "Một video đủ 15 giây" : "Một video có thời lượng theo lời thoại");
}

// Match whole saved V7 defaults, preserving any preferences around them.
const oldSellerOutline = block => block.replace(
  " as a seller speaking directly to one customer. Let the product guide the order of ideas.",
  " in four beats: a product-specific hook, supporting evidence, a practical benefit, then the result."
);
// 2.7.42 also contained extra breathing directions.
const previousFlexible = oldSellerOutline(previousWebInstructions(30))
  .replace("at about 4.1 Vietnamese syllables per second including normal phrasing", "at about four Vietnamese syllables per second plus pauses")
  .replace("one overall voice direction", "delivery notes by line")
  .replace(/^Write each time range as start–end seconds\..*$/m,
    "Write each time range as start–end seconds. Allocate by spoken length and breaths, covering the exact objective duration. In AUDIO AND VOICE PERFORMANCE give a short specific delivery cue per line. One warm Southern Vietnamese female voice, speaking to one customer in a lively, candid conversation. Keep her tone and accent consistent on and off camera. Stress one idea at a time, let short answers land and take a small breath between thoughts. Keep the ending relaxed. Begin immediately. Speak each quoted line once in order. Only the quoted Vietnamese lines are spoken.");
const fixedGoalInstructions = seconds => webInstructions(seconds, true);
const stockInstructions = [webInstructions, v383WebInstructions, previousWebInstructions, fixedGoalInstructions, legacyWebInstructions, actionWebInstructions, visibilityWebInstructions, baseWebInstructions].flatMap(build => [
  build(15), build(15).replace("58–66 syllables", "62–70 syllables"), build(15).replace("58–66 syllables", "52–60 syllables"), build(15).replace("58–66 syllables", "50–65 syllables"), build(30),
  build(30).replace("110–115 syllables", "88–115 syllables"),
  build(30).replace("110–115 syllables", "100–125 syllables"),
].flatMap(current => {
  const block = oldSellerOutline(current);
  const beats = /syllables in four beats: .*? Keep that cart line to one short sentence\./;
  return [
    current, block,
    block.replace("a product-specific hook, supporting evidence, a practical benefit", "a frustrating expense or hassle, the product and its real convenience, a specific use"),
    block.replace(beats, "syllables in four beats: a money sting, the product and its real convenience, a do-it-yourself situation, then the result. Do not end on a cart invitation."),
    block.replace(beats, "syllables with an immediate hook and a short friendly invitation to view the cart."),
  ];
})).concat(previousFlexible, [previousWebInstructions, webInstructions].map(build => build(30).replace(
  "One warm, close Southern Vietnamese female voice speaking directly to one customer. Start immediately and deliver the quoted lines once in order as one continuous conversation. Keep the same voice and pace across Dialogue and Voiceover. Let speech flow across every picture cut, including the invitation. Timestamps guide the pictures only. Use natural inflection for emphasis and finish the final word clearly.",
  "Use the voice already set for this project. Do not change accent, gender, age, pitch or timbre. Start immediately and deliver the quoted lines once in order as one continuous conversation. Keep one speaker across Dialogue and Voiceover. Do not add a second narrator. Let speech flow across every picture cut, including the invitation. Timestamps guide the pictures only. Finish the final word clearly.",
)));

function customPreferences(text) {
  return stockInstructions.reduce((value, block) => value.replace(block, ""), tuneSystemPrompt(text)).trim();
}

function requestRules(systemPrompt, seconds) {
  const rules = [webInstructions(seconds), voiceWritingGuide(seconds), "Chỉ viết một bản. Ưu tiên cách mở phù hợp với món và lựa chọn của người dùng. Không đưa hướng dẫn viết thoại vào kết quả."].join("\n");
  const custom = adaptWebRules(customPreferences(systemPrompt), seconds);
  return !custom ? rules : custom + "\n\nThe following V7 format and duration override earlier output templates. Honor the user's creative preferences.\n" + rules;
}

function webComboRule(options) {
  const mode = options.priceMode || "auto";
  if (mode === "no_price") return "";
  return comboPriceInstruction(detectPack(options.product, { skuName: options.skuName, usePagePrice: !!options.usePagePrice }));
}

function webUnitRule(options, duration) {
  const line = bundleUnitLine(options.product, {
    ...options, duration, pricePhrase: options.pricePhrase ?? phraseForPrice(options.skuPrice),
  });
  return line && "Câu đơn giá đã tính từ giá thật của combo. Có thể thêm nguyên câu này sau câu giá tổng, giữ nguyên cả dấu chấm. " + line;
}

export function buildGptWebPrompt(options = {}) {
  const { product, priceMode, skuPrice, systemPrompt, analysisText, duration, pricePhrase } = options;
  const seconds = Number(duration) === 15 ? 15 : 30;
  const analysis = String(analysisText || "").trim() || buildProductAnalysis({ ...options, duration: seconds });
  const priceRule = priceMode === "soft_price" ? softPriceInstruction(pricePhrase ?? phraseForPrice(skuPrice))
    : priceMode === "no_price" ? "Không nói giá." : "";
  return [requestRules(systemPrompt, seconds), analysis, priceRule && !analysis.endsWith(priceRule) && priceRule,
    webComboRule(options), webUnitRule(options, seconds), preferences(options)].filter(Boolean).join("\n\n");
}

/** Short price-in-dialogue line for GPT Project. No price when SKU amount is unverified. */
export function projectPriceSpeak({ priceMode, skuPrice, pricePhrase } = {}) {
  const mode = priceMode || "auto";
  const verified = clip(skuPrice, 40);
  if (mode === "no_price") return "Không nói giá.";
  if (mode === "soft_price") {
    const soft = String(pricePhrase ?? phraseForPrice(verified) ?? "").trim();
    return soft ? softPriceInstruction(soft) : "Không nói giá.";
  }
  if (verified) return `Chỉ nói đúng ${verified}. Không nói giá gạch ngang. Không đổi thành kiểu hơn một trăm nghìn hay mấy k.`;
  return "Không nói giá.";
}

function featureLine(card) {
  const bits = [
    ...(card.voiceLines || []).map((line) => String(line || "").trim()),
    ...(card.points || []).map((row) => String(row?.text || row || "").trim()),
  ].filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const bit of bits) {
    const key = bit.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(bit);
    if (out.length >= 6) break;
  }
  return out.length ? out.join(", ") : "";
}

function styleLabel(videoStyle, characterLabel) {
  const style = String(videoStyle || "").trim().toLowerCase();
  if (style === "hands") return "Hands-only UGC";
  if (style === "hybrid" || style === "presenter") return "Character UGC";
  if (style === "pov") return "Faceless POV";
  if (style === "product") return "Product Focus";
  const character = String(characterLabel || "").trim();
  if (/hands-only|chỉ tay/i.test(character)) return "Hands-only UGC";
  if (character && !/không lộ mặt|no on-camera|không tạo mặt/i.test(character)) return "Character UGC";
  return "Hands-only UGC";
}

export function buildGptProjectPayload(options = {}) {
  const { product, priceMode, skuName, skuPrice, pricePhrase, duration, characterLabel, voiceStyle, videoStyle } = options;
  const p = product || {};
  const card = productCard(p, skuName, writerEvidence(p, skuName));
  const seconds = Number(duration) === 15 ? 15 : 30;
  const selectedName = clip(skuName, 80);
  const pagePrice = clip(p.priceDisplay || p.price, 40);
  const verified = clip(skuPrice, 40);
  const priceShown = verified || pagePrice;
  const rating = p.reviewCount ? `${p.rating || "—"} (${p.reviewCount})` : clip(p.rating, 40);
  const features = featureLine(card);
  const voice = String(voiceStyle || "").trim() || "Nữ miền Nam";
  const format = videoStyle === "hybrid" && /không lộ mặt|không tạo mặt/i.test(characterLabel)
    ? "Faceless POV" : styleLabel(videoStyle, characterLabel);
  const sold = clip(p.sold, 60);
  const lines = [
    requestRules(options.systemPrompt, seconds),
    "",
    `Sản phẩm: ${clip(card.name, 400) || "(không có)"}`,
    `Thông tin bổ sung: ${clip([p.categoryPath || p.categoryName || p.category, ...card.points.slice(6).map(point => point.text)].filter(Boolean).join(" · "), 1800)}`,
    selectedName
      ? `SKU: ${selectedName}.`
      : "SKU: Sản phẩm gốc trên trang. Chỉ dùng đặc điểm chung đã xác nhận; không tự khẳng định một mẫu cụ thể.",
  ];
  if (priceShown) lines.push(`Giá: ${priceShown}.`);
  if (sold) lines.push(`Đã bán: ${sold}.`);
  if (rating) lines.push(`Đánh giá: ${rating}.`);
  if (features) lines.push(`Đặc điểm: ${clip(features, 420)}.`);
  if (card.sidePoints?.length) {
    lines.push("Tính năng phụ (nhắc tối đa một nhịp, không mở bài): " + clip(card.sidePoints.map((p) => p.text).join(" · "), 240));
  }
  if (card.cautions?.length) lines.push(`Cần tránh: ${clip(card.cautions.slice(0, 3).join("; "), 200)}.`);
  lines.push(
    "",
    seconds === 15 ? "Thời lượng: 15 giây." : "Thời lượng theo lời thoại, có thể ngắn hoặc dài hơn 30 giây.",
    `Phong cách: ${format}.`,
    `Giọng: ${clip(voice, 80)}.`,
    `Giá trong thoại: ${projectPriceSpeak({ priceMode, skuPrice, pricePhrase })}`,
  );
  const comboRule = webComboRule(options);
  if (comboRule) lines.push(comboRule);
  const unitRule = webUnitRule(options, seconds);
  if (unitRule) lines.push(unitRule);
  return [...lines, "Sử dụng ảnh đính kèm làm chuẩn sản phẩm.", preferences(options)].join("\n");
}
