/**
 * Split description / hashtags / light specs from scraped product text.
 */

export function splitDescriptionAndHashtags(raw) {
  const text = String(raw || "").trim();
  if (!text) return { description: "", hashtags: [], specs: "" };

  const hashtagRe = /#[\w\u00C0-\u024F\u1E00-\u1EFF]+/gu;
  const tags = [];
  const seen = new Set();
  let m;
  while ((m = hashtagRe.exec(text))) {
    const t = m[0];
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(t);
    }
  }

  let body = text
    .replace(/-{3,}/g, "\n")
    .replace(hashtagRe, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  // Heuristic specs block: lines with kích thước / trọng lượng / chất liệu / etc.
  const specLines = [];
  const descLines = [];
  for (const line of body.split(/\n+/)) {
    const l = line.trim();
    if (!l) continue;
    if (
      /^(kích thước|trọng lượng|chất liệu|phong cách|màu sắc|dung tích|công suất|xuất xứ|thương hiệu|sku|size|weight|material)\b/i.test(
        l
      ) ||
      /\b\d+\s*[x×*]\s*\d+/i.test(l)
    ) {
      specLines.push(l);
    } else {
      descLines.push(l);
    }
  }

  return {
    description: descLines.join("\n\n").trim() || body,
    specs: specLines.join("\n").trim(),
    hashtags: tags,
  };
}

export function enrichProductFields(product) {
  if (!product || typeof product !== "object") return product;
  const split = splitDescriptionAndHashtags(product.description);
  const next = { ...product };
  if (!next.hashtags?.length) next.hashtags = split.hashtags;
  if (!next.specs && split.specs) next.specs = split.specs;
  // Keep full original in descriptionRaw; clean body in description
  if (!next.descriptionRaw) next.descriptionRaw = product.description || "";
  if (split.description) next.description = split.description;
  next.priceDisplay = next.priceDisplay || next.price || "";
  if (Array.isArray(next.skus)) {
    next.skuPrices = next.skus.map((s) => ({
      id: s.id || "",
      name: s.name || "",
      price: s.price || next.priceDisplay || "",
      priceSource: s.priceSource || "unknown",
    }));
  }
  return next;
}

const SPEC_LABELS = [
  ["chất liệu", "Chất liệu"],
  ["kích thước", "Kích thước"],
  ["trọng lượng", "Trọng lượng"],
  ["phong cách", "Phong cách"],
  ["màu sắc", "Màu"],
  ["dung tích", "Dung tích"],
  ["công suất", "Công suất"],
  ["xuất xứ", "Xuất xứ"],
  ["thương hiệu", "Thương hiệu"],
  ["size", "Size"],
  ["material", "Chất liệu"],
  ["weight", "Trọng lượng"],
];

function cleanBriefLine(line) {
  return String(line || "")
    .replace(/\s+/g, " ")
    .replace(/^[-•·]\s*/, "")
    .trim();
}

function isBriefNoise(line) {
  if (!line || line.length < 6) return true;
  if (/^https?:\/\//i.test(line)) return true;
  if (/tiktok shop|săn giá siêu hời|ưu đãi độc quyền|freeship/i.test(line)) return true;
  return false;
}

function sameAsTitle(line, title) {
  if (!title || !line) return false;
  const a = line.toLowerCase();
  const b = title.toLowerCase();
  if (a === b) return true;
  if (b.includes(a) && a.length > 28) return true;
  if (a.includes(b) && a.length < b.length + 16) return true;
  return false;
}

function specLabel(line) {
  const low = line.toLowerCase();
  for (const [key, label] of SPEC_LABELS) {
    if (low.startsWith(key) || low.includes(`${key}:`) || low.includes(`${key} `)) return { key, label };
  }
  if (/\d+\s*[x×*]\s*\d+/i.test(line)) return { key: "kích thước", label: "Kích thước" };
  return null;
}

const TITLE_VOICE_PATTERNS = [
  /không\s+(?:kèm|bao\s*gồm|có\s+kèm|đi\s+kèm)\s+[^.;()]{1,60}/giu,
  /không\s+chứa\s+(?:PFAS|PTFE|PFOA)(?:[\s,&/]+(?:(?:và|hay)\s+)?(?:PFAS|PTFE|PFOA))*/giu,
  /(?<!không\s)(?:chống dính|gốm đá|(?:thành|lòng) (?:chảo|nồi) (?:cao|sâu)|mọi loại bếp|dễ (?:dàng )?(?:vệ sinh|lau chùi|làm sạch))/giu,
  /(?<!không\s)(?<!không có\s)(?:chống bụi|hạn chế bụi|(?:bảo quản|đựng) (?:đồ|thực phẩm) khô|ngăn riêng|quai xách|dây đeo(?: cổ tay)?)(?!\p{L})/giu,
  /(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:lít|lit|ml|cm|mm|kg|w)\b/giu,
  /(?<![\d.,])\d+(?:[.,]\d+)?\s*l\b/giu,
  /(?:cửa|nắp|mặt)\s+kính(?:\s+(?:quan\s+sát|cường\s+lực))?/giu,
  /(?<![\p{L}\d])(?:inox(?:\s*(?:201|304|316L?))?|thép\s+không\s+gỉ|thủy\s+tinh|silicone|cotton|gốm\s+sứ|nhựa\s+(?:ABS|PP|PET))(?![\p{L}\d])/giu,
  /(?<![\p{L}\d])(?:(?:bộ|set|combo|gói|hộp)\s*)?\d+\s*(?:chiếc|cái|món|đôi|tờ|túi|chai|cuộn|gói|bao|hộp)(?!\p{L})/giu,
  /ngăn\s+[\p{L}]+(?:\s+[\p{L}]+){0,2}/giu,
  /\d+\s+chế\s+độ(?:\s+nấu)?/giu,
  /bảo\s+hành\s+\d+\s*(?:năm|tháng)(?:\s+chỉ\s+đổi\s+không\s+sửa)?/giu,
  /sức\s+chứa\s+lớn/giu,
  /nhỏ\s+gọn/giu,
];

/** Phrases copied from the title when the description has no short say-lines. */
export function voiceBitsFromTitle(title, limit = 6) {
  const text = String(title || "");
  if (!text.trim()) return [];
  const hits = [];
  for (const re of TITLE_VOICE_PATTERNS) {
    const global = new RegExp(re.source, re.flags);
    let match;
    while ((match = global.exec(text))) {
      const phrase = match[0].replace(/\s+/g, " ").trim();
      if (phrase.length < 2 || phrase.length > 80) continue;
      hits.push({ start: match.index, end: match.index + match[0].length, phrase });
      if (match.index === global.lastIndex) global.lastIndex += 1;
    }
  }
  hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const kept = [];
  let cursor = -1;
  for (const hit of hits) {
    if (hit.start < cursor) continue;
    if (kept.some((row) => row.phrase.toLowerCase() === hit.phrase.toLowerCase())) continue;
    kept.push(hit);
    cursor = hit.end;
  }
  const soft = /^(sức chứa lớn|nhỏ gọn)$/i;
  const picked = [...kept.filter((hit) => !soft.test(hit.phrase)), ...kept.filter((hit) => soft.test(hit.phrase))]
    .slice(0, limit)
    .sort((a, b) => a.start - b.start);
  return picked.map((hit) => hit.phrase);
}

function shortProductName(title, bits) {
  let name = String(title || "");
  for (const bit of bits) {
    const index = name.toLowerCase().indexOf(bit.toLowerCase());
    if (index < 0) continue;
    name = `${name.slice(0, index)} ${name.slice(index + bit.length)}`;
  }
  name = name
    .replace(/\b[A-Z]{2,}\d{2,}\b/g, " ")
    .replace(/[()[\]|,]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–]+|[\s\-–]+$/g, "")
    .trim();
  if (name.length < 8 || name.length > 80) return "";
  if (name.length > String(title || "").length - 8) return "";
  return name;
}

/**
 * Brief for an affiliate video. Every line is copied from the product page.
 * Nothing is added as a benefit, claim, or hook.
 */
export function buildAffiliateBrief(product) {
  const p = product || {};
  const title = cleanBriefLine(p.title);
  const raw = [p.descriptionRaw || "", p.description || "", p.specs || ""].filter(Boolean).join("\n");
  const split = splitDescriptionAndHashtags(raw);
  const specSource = [p.specs || "", split.specs || ""].join("\n");
  const specLines = [];
  const seenSpec = new Set();
  for (const line of specSource.split(/\n+/).map(cleanBriefLine)) {
    if (!line || isBriefNoise(line) || seenSpec.has(line.toLowerCase())) continue;
    seenSpec.add(line.toLowerCase());
    specLines.push(line);
  }

  const descLines = [];
  const seenDesc = new Set();
  for (const line of String(split.description || p.description || "").split(/\n+/).map(cleanBriefLine)) {
    if (!line || isBriefNoise(line) || seenDesc.has(line.toLowerCase())) continue;
    if (specLines.some((s) => s.toLowerCase() === line.toLowerCase())) continue;
    seenDesc.add(line.toLowerCase());
    descLines.push(line);
  }

  const facts = [];
  const seenFact = new Set();
  for (const line of specLines) {
    const hit = specLabel(line);
    const label = hit?.label || "Thông số";
    let value = line;
    if (hit?.key) {
      value = line.replace(new RegExp(`^${hit.key}\\s*[:：\\-]?\\s*`, "i"), "").trim() || line;
    }
    const key = `${label}|${value}`.toLowerCase();
    if (seenFact.has(key)) continue;
    seenFact.add(key);
    facts.push({ label, value });
  }

  // The page can flatten its entire sales description into one line. Keep that
  // text available as the source, but never present it as a video opening.
  let angle = title || descLines.find((line) => line.length <= 180) || "";
  let say = descLines
    .filter((line) => line !== angle && !sameAsTitle(line, title) && line.length <= 180)
    .slice(0, 4);
  if (!say.length) {
    const bits = voiceBitsFromTitle(title, 8);
    if (bits.length) {
      say = bits;
      const short = shortProductName(title, voiceBitsFromTitle(title, 12));
      if (short) angle = short;
    }
  }
  const hashtags = (p.hashtags?.length ? p.hashtags : split.hashtags || []).slice(0, 14);

  const script = [
    angle ? `Câu mở:\n${angle}` : "",
    say.length ? `Nói trên video:\n${say.map((s) => `• ${s}`).join("\n")}` : "",
    facts.length
      ? `Thông số — giữ nguyên số:\n${facts.map((f) => `• ${f.label}: ${f.value}`).join("\n")}`
      : "",
    hashtags.length ? `Hashtag:\n${hashtags.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    angle,
    points: say,
    facts,
    hashtags,
    source: cleanBriefLine(p.descriptionRaw || p.description || ""),
    script,
  };
}
