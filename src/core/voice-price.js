// Only use a single VND amount. Reject ranges, abbreviated prices and placeholder amounts.
export function vndAmount(value) {
  const text = String(value || "").trim();
  if (!/^(?:₫|đ|vnd)?\s*(?:\d+|\d{1,3}(?:[.,\s]\d{3})+)\s*(?:₫|đ|vnd|vnđ|đồng)?$/iu.test(text)) return 0;
  const amount = Number(text.replace(/\D/g, ""));
  return Number.isSafeInteger(amount) && amount >= 1000 && amount < 1_000_000_000 ? amount : 0;
}

const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
function readGroup(n, forceHundreds = false) {
  const hundreds = Math.floor(n / 100);
  const tens = Math.floor(n / 10) % 10;
  const units = n % 10;
  const parts = [];
  if (hundreds || forceHundreds) parts.push(digits[hundreds], "trăm");
  if (tens >= 2) parts.push(digits[tens], "mươi");
  else if (tens === 1) parts.push("mười");
  // "linh" sounds natural in Southern sales VO ("một trăm linh năm ngàn"); "lẻ" often feels stiff/ngáo.
  else if (parts.length && units) parts.push("linh");
  if (units === 1 && tens >= 2) parts.push("mốt");
  else if (units === 5 && tens) parts.push("lăm");
  else if (units) parts.push(digits[units]);
  return parts.join(" ");
}

function readThousands(amount) {
  const millions = Math.floor(amount / 1_000_000);
  const thousands = Math.floor(amount / 1000) % 1000;
  return [
    millions ? readGroup(millions) + " triệu" : "",
    thousands ? readGroup(thousands, !!millions) + " ngàn" : "",
  ].filter(Boolean).join(" ");
}

// Only divide a single verified bundle total, never the spoken ceiling.
export function bundleUnitLine(product, { duration, skuName, skuPrice, priceMode, pricePhrase: phrase, usePagePrice }) {
  const total = vndAmount(skuPrice);
  if (Number(duration) !== 30 || priceMode !== "soft_price" || !total || !phrase || phrase !== pricePhrase(skuPrice)) return "";
  const variants = product?.skus || [];
  const title = String(product?.title || "");
  const selected = String(skuName || "").trim();
  if (variants.length > 1) {
    if (usePagePrice || !selected) return "";
    const matches = variants.filter(sku => sku.name === selected);
    if (matches.length !== 1 || matches[0].priceSource !== "sku" || vndAmount(matches[0].price) !== total) return "";
  }
  const source = (variants.length > 1 ? selected : [title, selected || variants[0]?.name].join(" ")).toLowerCase();
  if (/tặng|quà kèm|mua\s*\d+|\+|\d\s*[-–x×/]\s*\d+\s*(?:bịch|gói|chai|hộp|tuýp|lon|cái|chiếc|đôi|cuộn)/iu.test(source)) return "";
  const counts = [...source.matchAll(/(?<![\d.,])(\d{1,3})\s*(bịch|gói|chai|hộp|tuýp|lon|cái|chiếc|đôi|cuộn)(?!\p{L})/giu)];
  if (!counts.length || new Set(counts.map(m => m[1] + m[2])).size !== 1) return "";
  const [match, count, unit] = counts[0];
  const prefix = source.slice(0, counts[0].index).trim();
  if (!/(?:^|\s)(?:combo|set|lốc|thùng|bộ|gói)\s*(?:gồm|:)?$/iu.test(prefix)
      && !(selected && selected.toLowerCase() === match)) return "";
  const each = total / Number(count);
  if (Number(count) < 2 || !Number.isInteger(each) || each < 1000 || each >= 1_000_000) return "";
  const words = [readThousands(each), readGroup(each % 1000)].filter(Boolean).join(" ");
  return "Tính ra mỗi " + unit + " " + words + " đồng.";
}

// Counts on the listing refer to sales of the listing, not ratings or unique buyers.
export function soldPhrase(value) {
  const match = String(value || "").trim().match(/^(?:(?:đã (?:được )?bán|sold)\s*)?(\d+(?:[.,]\d+)?)\s*([kKmM])?\s*(?:đã (?:được )?bán|lượt bán|sold)?$/iu);
  if (!match) return "";
  const [, raw, suffix = ""] = match;
  if (!suffix && /[.,]/.test(raw) && !/^\d{1,3}[.,]\d{3}$/.test(raw)) return "";
  const scale = { k: 1000, m: 1000000 }[suffix.toLowerCase()] || 1;
  const count = suffix ? Number(raw.replace(",", ".")) * scale : Number(raw.replace(/[.,]/g, ""));
  if (count < 1000 || count >= 1_000_000_000) return "";
  const unit = count >= 1000000 ? 1000000 : 1000;
  const lower = Math.floor(count / unit) * unit;
  const prefix = count > lower ? "hơn " : suffix ? "khoảng " : "";
  return prefix + readThousands(lower) + " lượt bán";
}

// Choose the simplest nearby ceiling. Never round below the quoted amount.
export function pricePhrase(shown) {
  const words = priceCeilingWords(shown);
  if (!words) return "";
  const amount = vndAmount(shown);
  const ceiling = priceCeilingAmount(shown);
  return (ceiling > amount ? "chưa tới " : "tầm ") + words;
}

export function priceCeilingAmount(shown) {
  const amount = vndAmount(shown);
  if (!amount) return 0;
  for (const step of [1_000_000, 500_000, 100_000, 50_000, 10_000, 5_000, 1000]) {
    const ceiling = Math.ceil(amount / step) * step;
    if (ceiling >= 1_000_000_000 || ceiling * 100 > amount * 106) continue;
    return ceiling;
  }
  return 0;
}

export function priceCeilingWords(shown) {
  const ceiling = priceCeilingAmount(shown);
  return ceiling ? readThousands(ceiling) : "";
}

/** Soft ways to say the same ceiling. Never a lower number. */
export const PRICE_LINE_WRAPS = [
  (n) => `chưa tới ${n}`,
  (n) => `chưa đến ${n}`,
  (n) => `dưới ${n}`,
  (n) => `gần ${n}`,
  (n) => `khoảng ${n}`,
  (n) => `tầm ${n}`,
  (n) => `cỡ ${n}`,
  (n) => `giá chưa tới ${n}`,
  (n) => `giá khoảng ${n}`,
  (n) => `giá gần ${n}`,
  (n) => `giá tầm ${n}`,
];

export function pickPriceLine(shown, random = Math.random) {
  const words = priceCeilingWords(shown);
  if (!words) return "";
  // At an exact round price, avoid a false "chưa tới" or "dưới" hook.
  if (priceCeilingAmount(shown) === vndAmount(shown)) return pricePhrase(shown);
  const index = Math.floor(random() * PRICE_LINE_WRAPS.length);
  return PRICE_LINE_WRAPS[index](words);
}

export function softPriceInstruction(phrase) {
  if (!phrase) return "Không nói giá. Mở bằng điểm khác biệt hoặc lợi ích đã xác minh của đúng sản phẩm.";
  return `Khi nói giá, chỉ dùng đúng “${phrase}” một lần, gắn với món và điểm đáng mua. Đặt giá theo cách mở đã chọn. Không đọc số lẻ, không “chỉ với”, không đổi mốc, không bịa sale hay so với giá gạch ngang.`;
}

// ---------------------------------------------------------------------------
// v3.8.0: varied, truthful spoken price styles ("chưa tới", "khoảng", "gần", "hơn ... một xíu" ...)
// ---------------------------------------------------------------------------

function colloquialThousands(k) {
  // k = thousands, 1..999
  if (k < 100) return readThousands(k * 1000).replace(/ ngàn$/, "");
  const h = Math.floor(k / 100);
  const rest = k % 100;
  const head = h === 1 ? "trăm" : digits[h] + " trăm";
  if (rest === 0) return h === 1 ? "một trăm" : head;
  if (rest === 50) return head + " rưỡi";
  if (rest % 10 === 0) {
    const t = rest / 10;
    return head + " " + (t === 4 ? "tư" : t === 1 ? "mười" : digits[t]);
  }
  return readThousands(k * 1000).replace(/ ngàn$/, "");
}

function colloquialMillions(amount) {
  const m = Math.floor(amount / 1_000_000);
  const rest = amount % 1_000_000;
  if (!rest) return digits[m] + " triệu";
  if (rest === 500_000) return digits[m] + " triệu rưỡi";
  return readThousands(amount);
}

/** Casual spoken form of a round VND amount: 150000 -> "trăm rưỡi", 140000 -> "trăm tư". */
export function colloquialPriceWords(amount) {
  if (!amount || amount % 1000) return "";
  return amount >= 1_000_000 ? colloquialMillions(amount) : colloquialThousands(amount / 1000);
}

function niceSteps(amount) {
  // 5k steps only under 100k ("hai mươi lăm"); above that "một trăm linh năm" sounds stiff.
  if (amount < 100_000) return [100_000, 50_000, 10_000, 5_000];
  if (amount < 1_000_000) return [100_000, 50_000, 10_000];
  return [1_000_000, 500_000, 100_000, 50_000];
}

/** All truthful spoken price lines for a verified price, grouped by style. */
export function spokenPriceStyles(shown) {
  const amount = vndAmount(shown);
  if (!amount) return [];
  const out = [];
  const add = (style, text) => { if (text && !out.some((o) => o.text === text)) out.push({ style, text }); };
  const steps = niceSteps(amount);
  // Upper nice round mark strictly above the price, within 15%.
  let upper = 0;
  for (const step of steps) {
    const u = Math.ceil((amount + 1) / step) * step;
    if (u > amount && (u - amount) * 100 <= amount * 15) { upper = u; break; }
  }
  // Lower nice round mark strictly below the price, within 8%.
  let lower = 0;
  for (const step of steps) {
    const l = Math.floor((amount - 1) / step) * step;
    if (l > 0 && l < amount && (amount - l) * 100 <= amount * 8) { lower = l; break; }
  }
  // Nearest nice round mark (10k under 1 triệu), within 6%.
  let near = 0;
  {
    const step = amount < 1_000_000 ? 10_000 : 100_000;
    const n = Math.round(amount / step) * step;
    if (n > 0 && Math.abs(n - amount) * 100 <= amount * 6) near = n;
  }
  const k = amount / 1000;
  const exactRound = amount % (amount < 1_000_000 ? 10_000 : 100_000) === 0;
  const canh = (m) => (m === 100_000 ? "một cành" : m === 150_000 ? "cành rưỡi" : "");
  if (upper && !exactRound) {
    const w = colloquialPriceWords(upper);
    if (canh(upper)) add("cành", "chưa tới " + canh(upper));
    add("chưa tới", "chưa tới " + w);
    add("chưa đến", "chưa đến " + w);
    if ((upper - amount) * 100 <= amount * 8) add("gần", "gần " + w);
  }
  if (near) {
    const w = colloquialPriceWords(near);
    if (canh(near)) add("cành", "tầm " + canh(near));
    add("khoảng", "khoảng " + w);
    add("tầm", "tầm " + w);
    add("chỉ độ", "chỉ độ " + w + " thôi á");
    if (near < amount) add("mới có tầm", "mới có tầm hơn " + w);
    else if (near === amount) add("mới có tầm", "mới có tầm " + w);
  }
  if (lower && !exactRound) {
    const w = colloquialPriceWords(lower);
    add("hơn một xíu", "hơn " + w + " một xíu");
    add("nhỉnh chút xíu", "nhỉnh " + w + " chút xíu");
  }
  if (amount < 1_000_000 && Number.isInteger(k) && k >= 20 && k % 10 !== 0) {
    const tens = Math.floor(k / 10) * 10;
    const w = colloquialThousands(tens);
    add("loanh quanh", "loanh quanh " + w + " mấy");
  }
  if (exactRound || !out.length) {
    const w = colloquialPriceWords(amount) || readThousands(amount);
    add("tầm", "tầm " + w);
    add("khoảng", "khoảng " + w);
  }
  return out;
}

/** How many recent spoken-price molds to avoid on the next video. */
export const RECENT_PRICE_STYLE_LIMIT = 3;

const STYLE_FAMILY = {
  "chưa tới": "chưa tới",
  "chưa đến": "chưa tới",
  "gần": "gần",
  "khoảng": "tầm",
  "tầm": "tầm",
  "chỉ độ": "tầm",
  "mới có tầm": "tầm",
  "hơn một xíu": "hơn",
  "nhỉnh chút xíu": "hơn",
  "loanh quanh": "loanh quanh",
};

const PRICE_HINT = /(?:ngàn|nghìn|trăm|triệu|cành|rưỡi|đồng|\bk\b|mươi|mấy)/iu;

function familyFromMatch(source, pattern) {
  const m = String(source || "").match(pattern);
  return m && PRICE_HINT.test(m[0]) ? m[0] : "";
}

/** Group a spoken price line into a mold: tầm / chưa tới / gần / hơn / loanh quanh. */
export function priceStyleFamily(text) {
  const s = String(text || "").normalize("NFC").replace(/\s+/g, " ").toLowerCase();
  if (!s) return "";
  if (familyFromMatch(s, /(?:chưa\s*(?:tới|đến)|dưới)\s+[^.,!?]{0,40}/u)) return "chưa tới";
  if (familyFromMatch(s, /loanh\s*quanh\s+[^.,!?]{0,40}/u)) return "loanh quanh";
  if (familyFromMatch(s, /(?:hơn|nhỉnh)\s+[^.,!?]{0,32}(?:một\s+xíu|chút\s+xíu|\bxíu\b)/u)) return "hơn";
  if (familyFromMatch(s, /\bgần\s+[^.,!?]{0,40}/u)) return "gần";
  if (familyFromMatch(s, /(?:chỉ\s*độ|mới có tầm|\btầm\b|\bkhoảng\b|\bcỡ\b)\s+[^.,!?]{0,40}/u)) return "tầm";
  return "";
}

/** Family of a spokenPriceStyles() entry (cành lines follow their wrapper). */
export function familyOfSpokenStyle(entry) {
  const style = typeof entry === "object" && entry ? String(entry.style || "") : "";
  const text = typeof entry === "string" ? entry : String(entry?.text || "");
  if (style === "cành") return /chưa\s*(?:tới|đến)/u.test(text) ? "chưa tới" : "tầm";
  return STYLE_FAMILY[style] || priceStyleFamily(text);
}

/** Newest-first unique price molds from recent videos (dialogue first, then locked line). */
export function recentPriceFamilies(history, limit = RECENT_PRICE_STYLE_LIMIT) {
  const cap = Math.max(1, Number(limit) || RECENT_PRICE_STYLE_LIMIT);
  const rows = [...(history || [])];
  if (rows.some((row) => row?.at)) {
    rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  }
  const out = [];
  for (const row of rows) {
    const family = priceStyleFamily([row?.dialogue, row?.hook, row?.cta].filter(Boolean).join(". "))
      || priceStyleFamily(row?.priceLine)
      || String(row?.priceFamily || "").trim();
    if (!family || out.includes(family)) continue;
    out.push(family);
    if (out.length >= cap) break;
  }
  return out;
}

/** Pick one truthful spoken price line, skipping the last 2–3 molds when others exist. */
export function pickSpokenPriceStyle(shown, random = Math.random, avoid = []) {
  if (Array.isArray(random)) {
    avoid = random;
    random = Math.random;
  }
  const list = spokenPriceStyles(shown);
  if (!list.length) return "";
  const blocked = new Set((avoid || []).filter(Boolean));
  const pool = blocked.size ? list.filter((row) => !blocked.has(familyOfSpokenStyle(row))) : list;
  const pick = pool.length ? pool : list;
  const roll = typeof random === "function" ? random() : Math.random();
  return pick[Math.min(pick.length - 1, Math.floor(roll * pick.length))].text;
}

export const PRICE_HOOK_PLACEMENT = " HOOK GIÁ: đặt đúng cụm giá này ngay trong CÂU ĐẦU TIÊN (câu mở hook), gắn liền với món khách nhận được hoặc một điểm đáng mua có thật của món, nói tự nhiên kiểu @linatran121 và đổi cách mở giá giữa các video (giá đứng đầu câu, hoặc gọi món/lợi ích ngắn rồi tới giá ngay trong cùng câu đầu). Chỉ nhắc giá đúng một lần ở câu đầu, KHÔNG nhắc lại giá ở cuối bài hay trước câu mời giỏ. Giá thật là ";
export function variedPriceInstruction(line, shown, pack = null, avoid = [], priceHook = false) {
  const blocked = [...new Set((avoid || []).filter(Boolean))];
  const wrap = pack
    ? " Giá này là của " + pack.label + " (" + pack.count + " món), không phải 1 món. BẮT BUỘC gắn số lượng vào đúng câu giá, ví dụ «cả " + pack.label + " " + line + " thôi á». Không nói giá như thể chỉ mua một món."
    : "";
  const rotate = blocked.length
    ? " Video sát nhau vừa dùng khuôn " + blocked.map((family) => "«" + family + "»").join(", ") + " — cấm lặp, nhất là không tự chuyển sang «tầm … thôi á» / «chỉ độ … thôi á» nếu đó không phải cụm đã chọn."
    : " Xoay khuôn giá giữa các video («chưa tới», «hơn … xíu», «loanh quanh», «gần …», «tầm»); không để video sát nhau cùng «tầm/chỉ độ … thôi á».";
  return "Nhắc giá ĐÚNG MỘT LẦN trong bài, đúng cụm «" + line + "» (giữ nguyên khuôn và số, được bọc trong câu). Không đổi sang khuôn khác."
    + rotate
    + (priceHook
      ? PRICE_HOOK_PLACEMENT + String(shown).trim() + ": chỉ dùng mốc trung thực với giá này, không nói mốc thấp hơn giá thật theo kiểu «chưa tới/gần» sai, không đọc khô «… nghìn đồng», không bịa giá gạch, sale hay miễn ship."
      : " Giá thật là " + String(shown).trim() + ": chỉ dùng mốc trung thực với giá này, không nói mốc thấp hơn giá thật theo kiểu «chưa tới/gần» sai, không đọc khô «… nghìn đồng», không bịa giá gạch, sale hay miễn ship. Gắn giá vào câu đang nói về món, ví dụ cuối phần giữa hoặc trước câu mời giỏ, để giá nghe liền mạch với lời khen (kiểu «Nhỏ gọn vậy mà «giá» thôi á!») chứ không thành một câu rời đọc bảng giá kiểu «Nguyên chiếc … «giá».»; nếu mở bài không phải kiểu mở giá thì đừng mở bằng giá.")
    + wrap;
}
