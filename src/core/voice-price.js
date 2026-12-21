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
