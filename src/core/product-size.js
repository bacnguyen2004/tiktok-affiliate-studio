// Verified product size / dimension / capacity for the voiceover.
// TikTok Shop can remove product links from AI videos that never state the product size
// ("Thiếu kích thước sản phẩm trong nội dung do AI tạo"). Only report a size the listing states.
// Never guess a size from photos, and never turn power, voltage, battery, angle, price or pack counts into a size.

const L = "(?<![\\p{L}\\d])";
const R = "(?!\\p{L})";
const N = "(\\d+(?:[.,]\\d+)?)";
const LIN = "(mm|cm|phân|mét|inch)";

function norm(text) {
  return String(text || "").normalize("NFC").toLowerCase()
    .replace(/[\uFFFC\u200B]/gu, " ")
    .replace(/[×✕✖＊*]/g, "x")
    .replace(/\s+/g, " ")
    .trim();
}

function num(raw) {
  return Number(String(raw).replace(",", "."));
}

function fmt(n) {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

function linUnit(u) {
  const s = String(u || "").toLowerCase();
  if (s === "mm") return "mm";
  if (s === "mét") return "m";
  if (s === "inch") return "inch";
  return "cm"; // cm, phân
}

function toCm(value, unit) {
  if (unit === "mm") return value / 10;
  if (unit === "m") return value * 100;
  if (unit === "inch") return value * 2.54;
  return value;
}

function capUnit(u) {
  return /^m/i.test(u) ? "ml" : "l";
}

const DIM_LABEL = { "dài": "dài", "chiều dài": "dài", "rộng": "rộng", "chiều rộng": "rộng", "ngang": "ngang", "cao": "cao", "chiều cao": "cao", "sâu": "sâu" };

/**
 * Size facts stated in one piece of listing text.
 * Each fact: { family: "dim" | "cap" | "apparel", key, label, values: [{ v, unit }], labeled }
 */
export function scanSizeText(text) {
  const s = norm(text);
  if (!s) return [];
  const facts = [];
  const taken = [];
  const free = (start, end) => !taken.some(([a, b]) => start < b && end > a);
  const take = (m) => taken.push([m.index, m.index + m[0].length]);

  // Bedding / mattress: 1m6x2m, 1m8 x 2m, 2m2x2m
  for (const m of s.matchAll(new RegExp(L + "(\\d)m(\\d)?\\s*x\\s*(\\d)m(\\d)?" + R, "gu"))) {
    take(m);
    const a = Number(m[1]) + (m[2] ? Number(m[2]) / 10 : 0);
    const b = Number(m[3]) + (m[4] ? Number(m[4]) / 10 : 0);
    facts.push({ family: "dim", key: "mx" + fmt(a) + "x" + fmt(b), label: m[0].replace(/\s+/g, ""), values: [{ v: a, unit: "m" }, { v: b, unit: "m" }], bedding: true, labeled: true });
  }

  // 2D / 3D: 30x20cm, 30 x 20 x 15 cm, 30cm x 20cm, 300x200mm
  const part = N + "\\s*(mm|cm|m|mét|phân)?";
  const dims = new RegExp(L + part + "\\s*x\\s*" + part + "(?:\\s*x\\s*" + part + ")?\\s*(mm|cm|mét|m|phân)?" + R, "gu");
  for (const m of s.matchAll(dims)) {
    if (!free(m.index, m.index + m[0].length)) continue;
    const units = [m[2], m[4], m[6], m[7]].filter(Boolean);
    if (!units.length) continue; // "2 x 3" without a unit is not a size
    const tail = units[units.length - 1];
    const vals = [];
    const nums = [[m[1], m[2]], [m[3], m[4]]];
    if (m[5] != null) nums.push([m[5], m[6]]);
    for (const [n, u] of nums) {
      const unit = linUnit(u || tail);
      vals.push({ v: toCm(num(n), unit), unit: "cm", raw: n, rawUnit: unit });
    }
    take(m);
    const label = nums.map(([n, u]) => n + (u && linUnit(u) !== linUnit(tail) ? linUnit(u) : "")).join("x") + linUnit(tail);
    facts.push({ family: "dim", key: "d" + vals.map((x) => fmt(x.v)).join("x"), label, values: vals, labeled: true, multi: true });
  }

  // Diameter: phi 24cm, φ24, đường kính 28cm, dk 28 cm
  for (const m of s.matchAll(new RegExp("(?:(?<![\\p{L}])(?:phi|đường kính|đk)|φ)\\s*[:=]?\\s*" + N + "\\s*(mm|cm|phân)?" + R, "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    if (!m[2] && !/phi|φ|đường kính/.test(m[0])) continue;
    take(m);
    const unit = linUnit(m[2] || "cm");
    facts.push({ family: "dim", key: "phi" + fmt(toCm(num(m[1]), unit)), label: "đường kính " + m[1] + unit, values: [{ v: toCm(num(m[1]), unit), unit: "cm" }], diameter: true, labeled: true });
  }

  // Labeled axis: dài 40cm, chiều cao: 30 cm, ngang 25cm
  for (const m of s.matchAll(new RegExp(L + "(chiều dài|chiều rộng|chiều cao|dài|rộng|ngang|cao|sâu)\\s*[:=]?\\s*" + N + "\\s*" + LIN + R, "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    take(m);
    const unit = linUnit(m[3]);
    const axis = DIM_LABEL[m[1]] || m[1];
    facts.push({ family: "dim", key: axis + fmt(toCm(num(m[2]), unit)), label: axis + " " + m[2] + unit, values: [{ v: toCm(num(m[2]), unit), unit: "cm" }], axis, labeled: true });
  }

  // Plain linear: 40cm, 40 cm, 500mm, 1.2m, 1m2, 40 phân, 12 inch
  for (const m of s.matchAll(new RegExp("(?<![\\d.,])" + L + N + "\\s*" + LIN + R, "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    take(m);
    const unit = linUnit(m[2]);
    facts.push({ family: "dim", key: "l" + fmt(toCm(num(m[1]), unit)), label: m[1] + unit, values: [{ v: toCm(num(m[1]), unit), unit: "cm" }], labeled: false });
  }
  for (const m of s.matchAll(new RegExp("(?<![\\d.,])" + L + "(\\d)m(\\d)(?![\\d\\p{L}])", "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    take(m);
    const v = Number(m[1]) + Number(m[2]) / 10;
    facts.push({ family: "dim", key: "l" + fmt(v * 100), label: m[0], values: [{ v: v * 100, unit: "cm" }], labeled: false });
  }
  for (const m of s.matchAll(new RegExp("(?<![\\d.,])" + L + N + "\\s*m(?![\\d\\p{L}²2/])", "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    take(m);
    facts.push({ family: "dim", key: "l" + fmt(num(m[1]) * 100), label: m[1] + "m", values: [{ v: num(m[1]) * 100, unit: "cm" }], labeled: false });
  }

  // Capacity: 1.3L, 2.5 lít, 500ml, 1000ml
  for (const m of s.matchAll(new RegExp("(?<![\\d.,])" + L + N + "\\s*(ml|mililit|mi-li-lít|lít|lit|l)" + R, "gu"))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    const before = s.slice(Math.max(0, m.index - 8), m.index);
    if (/(?:size|sz|cỡ)\s*$/iu.test(before) && /^l$/i.test(m[2])) continue;
    take(m);
    const unit = capUnit(m[2]);
    const litres = unit === "ml" ? num(m[1]) / 1000 : num(m[1]);
    facts.push({ family: "cap", key: "c" + fmt(litres), label: m[1] + (unit === "ml" ? "ml" : "L"), values: [{ v: litres, unit: "l" }], display: { n: m[1], unit }, labeled: /dung tích|thể tích/.test(before) });
  }

  // Apparel / shoe sizes only when written as a size: size M, size 42, sz L
  for (const m of s.matchAll(/(?<![\p{L}])(?:size|sz)\s*[:=]?\s*(xxxl|xxl|xl|xs|s|m|l|\d{2})(?![\p{L}\d])/giu)) {
    if (!free(m.index, m.index + m[0].length)) continue;
    take(m);
    const v = m[1].toUpperCase();
    facts.push({ family: "apparel", key: "s" + v, label: "size " + v, values: [{ v, unit: "size" }], labeled: true });
  }
  return facts;
}

function uniqBy(list, fn) {
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const k = fn(x);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
}

function magnitude(f) {
  if (f.family === "cap") return f.values[0].v;
  if (f.family === "apparel") return 0;
  return Math.max(...f.values.map((x) => x.v));
}

/** Pick the size family a listing leads with: physical dimensions beat capacity beat apparel. */
function chooseFamily(facts) {
  for (const fam of ["dim", "cap", "apparel"]) {
    const rows = facts.filter((f) => f.family === fam);
    if (rows.length) return rows;
  }
  return [];
}

function distinctKeys(rows) {
  return uniqBy(rows, (f) => f.family === "dim" ? f.values.map((x) => fmt(x.v)).join("x") + (f.bedding ? "b" : "") : f.key);
}

/** "dài 40cm rộng 15cm": different axes of ONE item, not several sizes. */
function axisGroup(fam) {
  if (!fam.length || fam[0].family !== "dim") return null;
  const axes = fam.filter((f) => f.axis);
  if (axes.length !== fam.length || axes.length < 2) return null;
  return new Set(axes.map((f) => f.axis)).size === axes.length ? axes : null;
}

function rangeResult(rows, source) {
  const list = distinctKeys(rows).sort((a, b) => magnitude(a) - magnitude(b));
  return { kind: list.length > 1 ? "range" : "single", family: list[0].family, source, facts: list, label: list.map((f) => f.label).join(", ") };
}

function singleResult(f, source) {
  return { kind: "single", family: f.family, source, facts: [f], label: f.label };
}

function isPlaceholderSku(name) {
  return /^(?:mặc định|default|sản phẩm gốc(?: trên trang)?|page|n\/a|none|-)$/iu.test(String(name || "").trim());
}

function listingFacts(product) {
  const specs = scanSizeText(product?.specs || "").map((f) => ({ ...f, source: "specs" }));
  const descRaw = String(product?.descriptionRaw || "").trim() || String(product?.description || "");
  const desc = scanSizeText(descRaw).map((f) => ({ ...f, source: "description" }));
  const attrs = Array.isArray(product?.attributes)
    ? product.attributes.map((a) => (typeof a === "string" ? a : [a?.name, a?.value].filter(Boolean).join(": "))).join("\n")
    : String(product?.attributes || "");
  const attr = scanSizeText(attrs).map((f) => ({ ...f, source: "specs" }));
  return { specs: [...specs, ...attr], desc };
}

/**
 * Verified size of the item being sold.
 * 1) selected SKU name (or the only SKU) when it states a size;
 * 2) several SKU sizes and none picked -> honest range of the SKU sizes;
 * 3) title; 4) specs / attributes; 5) description.
 * Returns null when the listing states no size.
 */
export function detectProductSize(product, { skuName = "", skuIndex = null } = {}) {
  const skus = (Array.isArray(product?.skus) ? product.skus : []).filter((s) => !isPlaceholderSku(s?.name));
  let selected = String(skuName || "").trim();
  if (isPlaceholderSku(selected)) selected = "";
  if (!selected && skuIndex != null && skuIndex !== "" && Array.isArray(product?.skus) && product.skus[Number(skuIndex)]) {
    const name = String(product.skus[Number(skuIndex)].name || "").trim();
    if (!isPlaceholderSku(name)) selected = name;
  }
  if (!selected && skus.length === 1) selected = String(skus[0].name || "").trim();

  if (selected) {
    const own = chooseFamily(scanSizeText(selected));
    const rows = distinctKeys(own);
    if (rows.length === 1) return singleResult(rows[0], "sku");
    if (rows.length > 1) return rangeResult(rows, "sku");
  } else if (skus.length > 1) {
    const perSku = skus.map((s) => distinctKeys(chooseFamily(scanSizeText(s?.name || ""))));
    const withSize = perSku.filter((rows) => rows.length);
    const all = distinctKeys(withSize.flat());
    const families = new Set(all.map((f) => f.family));
    if (all.length > 1 && families.size === 1) return rangeResult(all, "skus");
    if (all.length === 1 && withSize.length === skus.length) return singleResult(all[0], "skus");
    // Some SKUs carry a size and others do not, or families mix: fall through to the listing,
    // but never claim a single SKU-only size that the other variants may not share.
    if (all.length >= 1 && withSize.length !== skus.length) {
      const title = distinctKeys(chooseFamily(scanSizeText(product?.title || "")));
      if (!title.length) return all.length > 1 ? rangeResult(all, "skus") : null;
    }
  }

  const title = distinctKeys(chooseFamily(scanSizeText(product?.title || product?.name || "")));
  if (title.length === 1) return singleResult(title[0], "title");
  if (title.length > 1) {
    const axes = axisGroup(title);
    if (axes) return { kind: "single", family: "dim", source: "title", facts: axes, label: axes.map((f) => f.label).join(", "), axes: true };
    return rangeResult(title, "title");
  }

  const { specs, desc } = listingFacts(product);
  for (const [rows, source] of [[specs, "specs"], [desc, "description"]]) {
    const fam = distinctKeys(chooseFamily(rows));
    if (!fam.length) continue;
    if (fam.length === 1) return singleResult(fam[0], source);
    // Several sizes in specs/description: a list of variants ("30cm, 40cm, 50cm") is a range.
    // Different axes of one item (dài 40cm, rộng 20cm) describe one size.
    const axes = axisGroup(fam);
    if (axes) return { kind: "single", family: "dim", source, facts: axes, label: axes.map((f) => f.label).join(", "), axes: true };
    const multi = fam.filter((f) => f.multi || f.bedding);
    if (multi.length === 1 && fam.length > 1 && fam.every((f) => f === multi[0] || !f.labeled)) return singleResult(multi[0], source);
    return rangeResult(fam, source);
  }
  return null;
}

// ---------- spoken Vietnamese ----------
const ONES = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
function speakInt(n) {
  n = Math.round(n);
  if (n < 10) return ONES[n];
  if (n < 20) return "mười" + (n === 10 ? "" : n === 15 ? " lăm" : " " + ONES[n - 10]);
  if (n < 100) {
    const t = Math.floor(n / 10), o = n % 10;
    return ONES[t] + " mươi" + (o === 0 ? "" : o === 1 ? " mốt" : o === 4 ? " tư" : o === 5 ? " lăm" : " " + ONES[o]);
  }
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    return ONES[h] + " trăm" + (r === 0 ? "" : r < 10 ? " lẻ " + ONES[r] : " " + speakInt(r));
  }
  return String(n);
}
function speakNum(raw) {
  const s = String(raw).replace(",", ".");
  if (!s.includes(".")) return speakInt(Number(s));
  const [a, b] = s.split(".");
  if (/^50*$/.test(b) && b.length === 1) return speakInt(Number(a)) + " rưỡi";
  return speakInt(Number(a)) + " phẩy " + b.split("").map((d) => ONES[Number(d)]).join(" ");
}

function speakFact(f) {
  if (f.family === "apparel") return f.label;
  if (f.family === "cap") {
    const { n, unit } = f.display;
    const said = speakNum(n);
    if (unit === "ml") return said + " ml";
    return said.endsWith(" rưỡi") ? said.slice(0, -5) + " lít rưỡi" : said + " lít";
  }
  if (f.bedding) {
    const say = (v) => {
      const whole = Math.floor(v), tenth = Math.round((v - whole) * 10);
      return speakInt(whole) + " mét" + (tenth ? " " + ONES[tenth] : "");
    };
    return say(f.values[0].v) + " nhân " + say(f.values[1].v);
  }
  if (f.multi) {
    const parts = f.values.map((x) => speakNum(x.raw) + (x.rawUnit === "m" ? " mét" : x.rawUnit === "mm" ? " mi-li-mét" : ""));
    const tailUnit = f.values.some((x) => x.rawUnit === "m") ? "" : " phân";
    return parts.join(" nhân ") + tailUnit;
  }
  const v = f.values[0];
  const rawUnit = (f.label.match(/(mm|cm|m|phân|inch)$/i) || [])[1] || "cm";
  let body;
  if (/inch/i.test(rawUnit)) body = speakNum((f.label.match(/[\d.,]+/) || ["0"])[0]) + " inch";
  else if (/^m$/i.test(rawUnit) || /^\dm\d$/.test(f.label)) {
    const m = v.v / 100;
    const whole = Math.floor(m), tenth = Math.round((m - whole) * 10);
    body = Number.isInteger(m) || String(f.label).includes(",") || String(f.label).includes(".")
      ? speakNum(fmt(m)) + " mét"
      : speakInt(whole) + " mét" + (tenth ? " " + ONES[tenth] : "");
  } else if (/mm/i.test(rawUnit) && v.v < 10) body = speakNum((f.label.match(/[\d.,]+/) || ["0"])[0]) + " mi-li-mét";
  else body = speakNum(fmt(v.v)) + " phân";
  if (f.diameter) return "đường kính " + body;
  if (f.axis) return f.axis + " " + body;
  return body;
}

export function spokenSize(size) {
  if (!size) return "";
  if (size.kind === "range") {
    const list = size.facts;
    const a = speakFact(list[0]);
    const b = speakFact(list[list.length - 1]);
    return "từ " + a + " tới " + b;
  }
  return size.facts.map(speakFact).join(", ");
}

const SOURCE_VI = { sku: "phân loại đã chọn", skus: "các phân loại", title: "tên sản phẩm", specs: "thông số", description: "mô tả shop" };

/** Main-instruction block. Always present: either the required size or a ban on inventing one. */
export function sizeInstruction(size) {
  if (!size) {
    return "KÍCH THƯỚC: Trang không ghi kích thước, số đo, dung tích hay size đã xác minh. KHÔNG tự bịa hay đoán kích thước, số đo, dung tích từ ảnh.";
  }
  const where = SOURCE_VI[size.source] || "trang";
  const spoken = spokenSize(size);
  if (size.kind === "range") {
    return "KÍCH THƯỚC — BẮT BUỘC: Trang có nhiều kích cỡ (" + size.label + ", theo " + where + ") và chưa chọn riêng một cỡ. "
      + "Lồng tự nhiên vào phần giữa thoại (sau câu hook giá đầu tiên) một ý nói thật về các cỡ có sẵn, bằng lời nói kiểu @linatran121, ví dụ «có đủ bản " + spoken + "», «có mấy cỡ " + spoken + " tha hồ chọn». "
      + "KHÔNG nói như thể chỉ có một kích cỡ; ý khoảng cỡ này được nói dù skuLock bảo bỏ danh sách kích cỡ riêng của từng mẫu. Không đọc khô kiểu bảng thông số. Giữ nguyên hook giá ở câu đầu.";
  }
  const example = size.family === "cap"
    ? "«lòng nồi " + spoken + " vừa đủ dùng»"
    : size.family === "apparel"
      ? "«" + spoken + " mặc vừa thoải mái»"
      : "«bản " + spoken + " để gọn lắm»";
  return "KÍCH THƯỚC — BẮT BUỘC: Trang có ghi kích thước đã xác minh: " + size.label + " (đọc là «" + spoken + "», theo " + where + "). "
    + "TikTok Shop có thể gỡ giỏ hàng video AI không nêu kích thước sản phẩm, nên thoại PHẢI có một chi tiết kích thước này, lồng tự nhiên vào phần giữa (sau câu hook giá đầu tiên), nói như người bán hàng kiểu @linatran121, ví dụ " + example + ", «ngang … cao … phân». "
    + "Đọc số bằng chữ cho tự nhiên; KHÔNG đọc khô kiểu «kích thước sản phẩm là … xăng-ti-mét», không đổi số đo, không thêm kích thước khác. Giữ nguyên hook giá ở câu đầu; chỉ nhắc kích thước ngay câu đầu nếu thật sự xuôi mà không làm mất hook giá.";
}

export function sizePacket(size) {
  if (!size) return { verified: false, instruction: sizeInstruction(null), rule: "Không có kích thước xác minh trên trang. Không bịa kích thước." };
  return {
    verified: true,
    kind: size.kind,
    label: size.label,
    spoken: spokenSize(size),
    source: SOURCE_VI[size.source] || size.source,
    instruction: sizeInstruction(size),
    rule: size.kind === "range"
      ? "Nói thật các cỡ có sẵn (" + size.label + "), không nói như chỉ có một cỡ."
      : "Nhắc đúng một lần kích thước " + size.label + " bằng lời nói tự nhiên ở phần giữa.",
  };
}

// ---------- review ----------
const WORD = "(?:không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|trăm|mươi|linh|lẻ|rưỡi|phẩy)";
const NUM_ANY = "(?:\\d+(?:[.,]\\d+)?|" + WORD + "(?:\\s+" + WORD + "){0,6})";
const SPOKEN_UNIT = "(?:cm|mm|phân|mét(?!\\s*vuông)|met\\b|m\\b|inch|xăng(?:\\s*ti)?(?:\\s*mét)?|xen\\s*ti(?:\\s*mét)?|mi\\s*li\\s*mét|lít|lit|ml|mi\\s*li\\s*lít)";

/** Does the dialogue state any physical size, dimension, capacity or apparel size? Digits or spoken words. */
export function mentionsSize(text) {
  const s = norm(text);
  if (!s) return false;
  if (scanSizeText(s).some((f) => f.family !== "apparel" || true)) return true;
  // "một mét hai", "hai mét"
  if (new RegExp(L + NUM_ANY + "\\s+mét(?:\\s+(?:mốt|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|rưỡi))?" + R, "iu").test(s)) return true;
  // spoken number followed by a size unit: "bốn mươi phân", "hai lít rưỡi", "ba mươi xăng"
  if (new RegExp(L + WORD + "(?:\\s+" + WORD + "){0,6}\\s+" + SPOKEN_UNIT + "(?!\\p{L})", "iu").test(s)) return true;
  // "size m", "size lớn"? only letter/number sizes
  if (/(?<![\p{L}])(?:size|sz)\s+(?:xxxl|xxl|xl|xs|s|m|l|nhỏ|vừa|lớn|đại|\d{1,2}|ét|em|en)(?![\p{L}\d])/iu.test(s)) return true;
  if (/(?<![\p{L}])(?:size|cỡ)\s+(?:nhỏ|vừa|lớn|đại)(?!\p{L})/iu.test(s)) return true;
  return false;
}

export function sizeMissingNote(text, size) {
  if (!size || !String(text || "").trim() || mentionsSize(text)) return "";
  const spoken = spokenSize(size);
  return "Trang có ghi kích thước (" + size.label + ") nhưng thoại chưa nhắc — thêm kích thước (ví dụ «" + spoken + "») để tránh TikTok Shop quét thiếu kích thước AI.";
}
