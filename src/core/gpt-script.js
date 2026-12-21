/** Turn the full product card into six spoken slots. Numbers must already be on the page. */

export const DEFAULT_GPT_MODEL = "gpt-4o-mini";
export const CTA_LINE = "Ai cần thì xem giỏ hàng bên dưới nha.";

const SYSTEM = `You write spoken Vietnamese lines for one 30-second TikTok Shop affiliate video.
The user message is the full product card from the page. It is the only source of facts.
Return one JSON object with string keys line04, line49, line915, line1521, line2126, line2630.
Rules:
- Young Southern Vietnamese, conversational, one short sentence per slot.
- line04 is about 4 seconds, line49 about 5 seconds, line915 and line1521 about 6 seconds, line2126 about 5 seconds, line2630 about 4 seconds.
- Use the price, original price, sku prices, sold count, rating, description, specs, and the lines marked preferToSay.
- Prefer preferToSay when choosing what to emphasize. Use price and description to make the line specific.
- Quote prices and numbers exactly as written. If the displayed price disagrees with sku prices, speak a sku price.
- Do not invent a discount, a percent, a material, or a number that is not on the card.
- line915 should use one spec or size and keep its numbers unchanged.
- line2630 invites the viewer to check the cart and may include one real price from the card.
- No hashtags inside the spoken lines.`;

export function normalizeModel(model) {
  const name = String(model || "").trim();
  if (!name || /\s/.test(name)) return DEFAULT_GPT_MODEL;
  return name.slice(0, 80);
}

export function productPacket(product, extra = {}) {
  const p = product || {};
  const skus = (Array.isArray(p.skus) ? p.skus : [])
    .slice(0, 12)
    .map((sku) => ({ name: String(sku?.name || sku?.id || ""), price: String(sku?.price || "") }))
    .filter((sku) => sku.name || sku.price);
  const prefer = (extra.preferToSay || []).map((line) => String(line || "").trim()).filter(Boolean);
  return {
    productName: String(p.title || extra.productTitle || ""),
    shop: String(p.seller || p.brand || ""),
    price: String(p.priceDisplay || p.price || ""),
    originalPrice: String(p.priceOriginal || ""),
    sold: String(p.sold || ""),
    rating: String(p.rating || ""),
    reviewCount: String(p.reviewCount || ""),
    description: String(p.descriptionRaw || p.description || "").slice(0, 2500),
    specs: String(p.specs || "").slice(0, 1500),
    skus,
    outfit: String(extra.outfit || ""),
    preferToSay: prefer,
    hashtags: extra.hashtags || p.hashtags || [],
  };
}

export function buildScriptRequest(input) {
  const facts = (input.facts || []).map((fact) => `${fact.label}: ${fact.value}`);
  const payload = productPacket(input.product, {
    productTitle: input.productTitle,
    outfit: input.outfit,
    preferToSay: [input.angle, ...(input.say || []), ...facts],
    hashtags: input.hashtags || [],
  });
  return {
    model: normalizeModel(input.model),
    temperature: 0.4,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: JSON.stringify(payload) },
    ],
  };
}

function sourceBlob(input) {
  const packet = productPacket(input?.product, {
    productTitle: input?.productTitle,
    outfit: input?.outfit,
    preferToSay: [input?.angle, ...(input?.say || []), ...(input?.facts || []).map((fact) => `${fact.label} ${fact.value}`)],
    hashtags: input?.hashtags || [],
  });
  return JSON.stringify(packet);
}

function leaksNewNumber(line, source) {
  const text = String(line || "");
  const percents = text.match(/\d+\s*%/g) || [];
  if (percents.some((item) => !source.includes(item.replace(/\s+/g, "")))) return true;
  const nums = text.match(/\d[\d.,]*/g) || [];
  return nums.some((token) => {
    const digits = token.replace(/[.,]/g, "");
    if (digits.length < 3) return false;
    return !source.includes(token) && !source.includes(digits);
  });
}

function pickLine(obj, names) {
  for (const name of names) {
    if (typeof obj?.[name] === "string") return obj[name].trim();
  }
  return "";
}

export function parseScriptResponse(content, input) {
  let raw = String(content || "").trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) raw = fence[1].trim();
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { ok: false, error: "GPT không trả JSON." };
  }
  const box = obj?.script && typeof obj.script === "object" ? obj.script : obj;
  const source = sourceBlob(input);
  const warnings = [];
  const clean = (line, fallback = "") => {
    const text = String(line || "").replace(/\s+/g, " ").trim();
    if (!text) return fallback;
    if (leaksNewNumber(text, source)) {
      warnings.push("Đã bỏ câu có số không có trên trang.");
      return fallback;
    }
    return text;
  };
  const lines = {
    line04: clean(pickLine(box, ["line04", "line_04", "s04"])),
    line49: clean(pickLine(box, ["line49", "line_49", "s49"])),
    line915: clean(pickLine(box, ["line915", "line_915", "s915"])),
    line1521: clean(pickLine(box, ["line1521", "line_1521", "s1521"])),
    line2126: clean(pickLine(box, ["line2126", "line_2126", "s2126"])),
    line2630: clean(pickLine(box, ["line2630", "line_2630", "s2630"]), CTA_LINE) || CTA_LINE,
  };
  const tags = (input?.hashtags || []).join(" ");
  const caption = [input?.angle || lines.line04, tags].filter(Boolean).join("\n");
  return { ok: true, lines, caption, warnings };
}

export function safeApiError(message) {
  return String(message || "GPT lỗi")
    .replace(/sk-[A-Za-z0-9_\-]+/g, "sk-…")
    .slice(0, 240);
}
