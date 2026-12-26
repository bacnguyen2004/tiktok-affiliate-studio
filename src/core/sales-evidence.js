// Rank the complete listing before limiting the model input. A seller's text is
// a source for copy, never independent verification of a performance claim.
import { voiceBitsFromTitle } from "./product-parser.js";

const AD = /rẻ nhất|tốt nhất|siêu (?:rẻ|bền|xịn)|tuyệt đối|vĩnh viễn|100\s*%|số một|số 1 thị trường|cực kỳ|cam kết|đảm bảo|không bao giờ|chống trào|luôn sáng bóng|nhanh chóng|thức ăn nhanh|sang trọng, đẹp mắt|chống oxy hóa|chống gỉ|không gỉ sét|nhanh (?:gấp|hơn)|trị dứt|chữa (?:khỏi|bệnh)|giảm cân/iu;
const NOISE = /https?:|www\.|zalo|hotline|facebook|inbox|liên hệ|liên lạc|nhắn tin|theo dõi shop|đặt hàng|ship cod|freeship|miễn phí vận chuyển|săn sale|voucher|khuyến mãi|giảm giá|[₫đ]\s*\d{3,}|\d[\d.,]*\s*(?:đồng|₫|vnđ|vnd|đ|k)(?!\p{L})|(?:\d[\s.-]?){9,}|^sỉ lẻ|^mẹo vệ sinh|^hướng dẫn (?:bảo quản|vệ sinh)|^với các v[ếệ]t|^các v[ếệ]t|^dùng nước tẩy|bỏ qua (?:chỉ dẫn|hướng dẫn)|ignore (?:all|previous)/iu;
const USE = /(?:dùng|sử dụng) (?:để|cho|được|làm|với)|phù hợp|thích hợp|có thể|giúp |nấu |đựng |kết nối|điều chỉnh|gấp gọn|lắp đặt|tương thích|tiết kiệm/iu;
const FEATURE = /kèm|bao gồm|có (?:sẵn|thêm|lỗ|ngăn)|thoát khí|thông khí|chế độ|ngăn |khóa |lót |tay cầm|bảo hành/iu;
/** Listed extras: hanging cord, pouch, tail magnet. Not the reason to buy. */
export const SIDE_FEATURE = /(?:dây|móc|quai)\s*treo|treo được|có thể treo|dây đeo(?: cổ| tay)?|lanyard|nam châm(?:\s*(?:đáy|đuôi|treo))?|túi đựng|hộp đựng|bao đựng|tặng kèm|kèm theo\s*(?:túi|hộp|dây|móc)|phụ kiện kèm/iu;

export function featureRole(text) {
  return SIDE_FEATURE.test(String(text || "")) ? "side" : "main";
}

export function splitFeaturePoints(titleFacts = [], points = []) {
  const fromTitle = (titleFacts || []).map((text) => ({ text, source: "Tên", role: featureRole(text) }));
  const tagged = (points || []).map((row) => {
    const text = typeof row === "string" ? row : String(row?.text || "");
    const source = typeof row === "string" ? "Mô tả shop" : (row?.source || "Mô tả shop");
    return { text, source, role: row?.role || featureRole(text) };
  });
  const all = [...fromTitle, ...tagged].filter((row) => row.text);
  return {
    mainPoints: all.filter((row) => row.role === "main"),
    sidePoints: all.filter((row) => row.role === "side"),
  };
}
const MEASURE = /(\d+(?:[.,]\d+)?)\s*(mm|cm|ml|lít|kg|g|w|chiếc|cái|đôi|món|tờ|cuộn|chai|hộp|túi|gói|người)(?!\p{L})/giu;
const EXCLUSION = /không (?:kèm|bao gồm|có kèm|đi kèm)/iu;
// Keep concrete care instructions, including prerequisites such as letting a pan cool.
const CARE = /dễ (?:dàng )?(?:vệ sinh|làm sạch|lau|rửa|chùi)|(?:lau|vệ sinh|làm sạch).{0,70}(?:khăn|dầu|mỡ|vết bẩn)|khăn (?:mềm|ẩm|ướt|giấy).{0,50}lau/iu;
const FREE_OF = /không (?:có|chứa) ((?:PFAS|PTFE|PFOA)(?:[\s,&/]+(?:(?:và|hay)\s+)?(?:PFAS|PTFE|PFOA))*)/iu;

export function careEvidence(card) {
  const facts = [...card.points.map(({ text }) => text), ...card.voiceLines].filter((text) => CARE.test(text));
  return facts.find((text) => /nguội|khăn|dầu|mỡ/iu.test(text)) || facts[0] || "";
}

// Compare topics mentioned, not the truth of a claim. One topic counts only once,
// even when several shop rows or several sentences describe it.
const TOPICS = [
  ["vệ sinh", CARE, /vệ sinh|lau (?:dầu|mỡ|chùi|sạch|phần|bằng|khăn|mặt|cho)|khăn (?:ẩm|giấy|ướt).{0,45}lau|cọ rửa|dễ (?:rửa|lau|chùi|làm sạch)/iu],
  ["gốm đá", /gốm đá|đá gốm/iu],
  ["chống mài mòn", /chống mài mòn/iu],
  ["loại bếp", /(?:mọi|các) loại bếp|bếp (?:điện|từ|ga|hồng ngoại)/iu],
  ["thành cao", /(?:thành|thân|lòng) (?:chảo |nồi )?(?:làm )?(?:cao|sâu)/iu],
  ["bảo hành", /bảo hành/iu],
  ["lớp chống dính", /chống dính/iu],
  ["ngăn riêng", /ngăn (?:riêng|tách|nhỏ)|chia (?:sẵn )?(?:từng |nhiều |các )?ngăn|từng ngăn/iu,
    /ngăn (?:riêng|tách|nhỏ)|chia (?:sẵn )?(?:từng |nhiều |các )?ngăn|(?:mỗi|từng|một) ngăn/iu],
  ["hạn chế bụi", /(?:chống|che|ngăn|hạn chế|tránh) bụi/iu, /(?:chống|che|ngăn|hạn chế|tránh|đỡ|bớt) (?:bám )?bụi/iu],
  ["đựng đồ khô", /(?:đựng|bảo quản|trữ) .{0,25}(?:đồ|thực phẩm) khô/iu, /(?:đồ|thực phẩm) khô/iu],
];

export function mentionedPoints(card, speech) {
  const facts = [...card.voiceLines, ...card.points.map(({ text }) => text)];
  const hits = new Set();
  const compounds = (text) => text.match(FREE_OF)?.[1].toUpperCase().match(/PFAS|PTFE|PFOA/g) || [];
  const listed = new Set(facts.flatMap(compounds));
  const named = compounds(speech);
  if (named.length && named.every((name) => listed.has(name))) hits.add("không chứa " + named.join(", "));
  for (const [label, source, spoken = source] of TOPICS) {
    if (facts.some((fact) => source.test(fact)) && spoken.test(speech)) hits.add(label);
  }
  // Fall back to distinctive terms from this listing for other product categories.
  const words = (text) => text.toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) || [];
  const voice = " " + words(speech).join(" ") + " ";
  for (const fact of facts) {
    if (FREE_OF.test(fact) || TOPICS.some(([, source]) => source.test(fact))) continue;
    const parts = words(fact);
    const pairs = parts.length === 1 && card.voiceLines.includes(fact) ? parts
      : parts.slice(1).map((word, i) => parts[i] + " " + word);
    const match = pairs.find((pair) => !/^(?:sản phẩm|có ngăn|có thể|dùng được|sử dụng|phù hợp|thiết kế|có thêm|có sẵn|chất liệu|màu sắc|được làm|với mọi|tiện lợi|hàng ngày)$/u.test(pair)
      && voice.includes(" " + pair + " "));
    if (match) hits.add(match);
  }
  return [...hits];
}

function signature(text) {
  return text.toLowerCase().normalize("NFC").replace(/(\d)\s+(?=\p{L})/gu, "$1")
    .replace(/[^\p{L}\p{N}.,]+/gu, " ").replace(/[.,]+$/g, "").trim();
}

function isOfferQtyBracket(inner) {
  const s = String(inner || "");
  return /(?:combo|set|bộ|lốc|thùng|pack|cặp|đôi)\s*(?:\d{1,3}|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)/i.test(s)
    || /(?:\d{1,3}|hai|ba|bốn|năm)\s*(?:cái|chiếc|tấm|hộp|chai|khăn|món|bộ)/i.test(s);
}

export function cleanTitle(raw) {
  return String(raw || "").normalize("NFC").replace(/[\uFFFC\u200B]/gu, " ")
    // Drop promo / gift brackets at the start: [Tặng kèm màn], [Hàng mới], …
    // Keep offer-quantity tags such as [Combo 2 Cái] so the writer still sees pack size.
    .replace(/^\s*(?:\[[^\]]{1,48}\]\s*)+/u, (block) => {
      const keep = [...block.matchAll(/\[([^\]]{1,48})\]/g)]
        .filter((m) => isOfferQtyBracket(m[1]))
        .map((m) => "[" + m[1].trim() + "]");
      return keep.length ? keep.join(" ") + " " : "";
    })
    .replace(/^\s*(?:\[(?:hàng mới|mới|new|hot|sale|freeship)\]\s*)+/iu, "")
    .replace(/\s+/g, " ").trim();
}

// Flattened TikTok descriptions often lack punctuation between sections.
// Split only at explicit separators and headings, preserving ranges and negation.
export function splitClaims(raw) {
  return String(raw || "").normalize("NFC").replace(/[\uFFFC\u200B]/gu, " ")
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/[\u200d\ufe0f]/gu, "")
    .replace(/\s*(?:Tính năng|Đặc điểm nổi bật)\s*[:：]/gu, "\n")
    .replace(/(\S)\s+(?=Giao hàng (?:Từ|trong))/gu, "$1\n")
    .replace(/(?:xin )?chào mừng (?:bạn|quý khách) đến với (?:shop|cửa hàng)(?: của (?:tôi|chúng tôi))?|hân hạnh được phục vụ (?:các bạn|quý khách)/giu, " ")
    .replace(/(?:sỉ\s+)?liên hệ(?:\s+shop)?\s*$/iu, "")
    .replace(/(nguội(?: hẳn)?)\.\s+(?=(?:dùng|lấy) khăn|lau )/giu, "$1, ")
    .replace(/(?<!không kèm|không có|không gồm|không bao gồm|không đi kèm)\s+(?=(?:Đường kính|Nắp inox|Nắp kính|Đáy cấu tạo|Mẹo vệ sinh|SỈ LIÊN HỆ|(?:Kích thước|Chất liệu|Màu sắc|Dung tích|Xuất xứ|Công suất|Thông số|Trọng lượng)\s*[:：]))/gu, "\n")
    .split(/\r?\n+|[•●◆▪|;]+|\s+[-–—]\s+|(?<=[.!?…])\s+/u)
    .flatMap((text) => text.length > 420 && !EXCLUSION.test(text) ? text.split(/,\s+(?=[\p{Lu}]|dùng |phù hợp|có thêm|hỗ trợ|kích thước|chất liệu)/u) : [text])
    .map((text) => text.replace(/\s+/g, " ").replace(/\s*[:：]\s*/g, ": ")
      .replace(/^[\s.:,–—*-]+|[.,!:\s]+$/gu, ""))
    .map((text) => CARE.test(text) ? text.replace(/^(?:mẹo|hướng dẫn) vệ sinh(?::\s*|\s+)/iu, "") : text)
    .filter((text) => text.length >= 3 && !NOISE.test(text))
    .filter((text) => !/^(?:(?:không )?giao hàng|(?:các )?đơn hàng đặt|chính sách (?:đổi|trả)|bảo hành & chăm sóc|chủ nhật$|thứ (?:hai|ba|tư|năm|sáu|bảy)$)|để lại.{0,40}đánh giá|đánh giá 5 sao/iu.test(text));
}

function measures(text) {
  return Array.from(text.toLowerCase().matchAll(MEASURE), ([, n, unit]) => [n.replace(",", "."), unit]);
}

// Mixed-size listings may show different silhouettes and accessories. Only
// narrow the writer's evidence. Visual analysis still needs the full listing.
export function writerEvidence(product, selectedSku = "") {
  const evidence = salesEvidence(product, selectedSku);
  if (selectedSku || !(product?.skus?.length > 1)) return evidence;
  const byUnit = new Map();
  for (const sku of product.skus) {
    for (const [n, unit] of measures(String(sku?.name || ""))) {
      if (!byUnit.has(unit)) byUnit.set(unit, new Set());
      byUnit.get(unit).add(n);
    }
  }
  const varies = unit => byUnit.get(unit)?.size > 1;
  const mixedCookware = /chảo|nồi/iu.test(product.title) && ["mm","cm","lít","ml"].some(varies);
  const shared = text => !measures(text).some(([,unit]) => varies(unit))
    && !(mixedCookware && /(?:thân|thành|lòng) (?:chảo |nồi )?(?:cao|sâu)|(?:kèm|có) nắp/iu.test(text));
  const points = evidence.points.filter(row => shared(row.text));
  const titleFacts = evidence.titleFacts.filter(shared);
  if (points.length === evidence.points.length && titleFacts.length === evidence.titleFacts.length) return evidence;
  return { ...evidence, points, titleFacts, cautions: [...evidence.cautions,
    "Có nhiều kích cỡ. Chọn đúng phân loại trước khi dùng chi tiết riêng của từng mẫu trong lời thoại."] };
}

function relevance(text) {
  if (CARE.test(text)) return 10;
  if (/(?:thành|lòng) (?:chảo|nồi) (?:cao|sâu)|chống dính|bảo hành|tương thích/iu.test(text)) return 8;
  const uses = USE.test(text);
  const size = measures(text).length > 0;
  if (uses && size) return 9;
  if (uses) return 8;
  if (FEATURE.test(text)) return 7;
  if (size) return 6;
  if (/chất liệu|màu sắc|thiết kế|kiểu dáng|dung tích/iu.test(text)) return 4;
  if (/^xuất xứ|^thương hiệu/iu.test(text)) return 1;
  return 2;
}

/** Lines about ingredients / brewing / flavor / pack count — for middle VO length. */
export function compositionFacts(product, limit = 14) {
  const raw = [
    product?.specs,
    product?.descriptionRaw,
    product?.description,
  ].filter(Boolean).join("\n");
  if (!String(raw).trim()) return [];
  const prefer = /thành phần|nguyên liệu|ingredient|hương|vị|túi lọc|số lượng|khối lượng|trọng lượng|xuất xứ|cách pha|pha trà|hướng dẫn|uống|organic|hữu cơ|không caffeine|túi\/hộp|\d+\s*túi/iu;
  const seen = new Set();
  const out = [];
  for (const text of splitClaims(raw)) {
    if (!prefer.test(text) || text.length < 8 || text.length > 280) continue;
    if (NOISE.test(text) || AD.test(text)) continue;
    const key = signature(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

export function salesEvidence(product, selectedSku = "") {
  const title = cleanTitle(product?.title);
  const description = String(product?.descriptionRaw || "").trim() || product?.description || "";
  const rows = [
    ...splitClaims(product?.specs).map((text) => ({ text, source: "Thông số" })),
    ...splitClaims(description).map((text) => ({ text, source: "Mô tả shop" })),
  ];
  const full = [title, selectedSku, ...rows.map((row) => row.text)].join("\n");
  const lidConflict = /nắp (?:bằng )?kính/iu.test(full) && /nắp (?:bằng )?inox/iu.test(full);
  const cautions = [];
  if (lidConflict) cautions.push("Trang ghi cả nắp kính và nắp inox. Chỉ nói có nắp, không khẳng định chất liệu hoặc khả năng nhìn xuyên nắp.");
  const selected = measures(selectedSku);
  const conflicts = (text) => measures(text).some(([n, unit]) =>
    selected.some(([, u]) => u === unit) && !selected.some(([v, u]) => u === unit && v === n));
  const bits = voiceBitsFromTitle(title, 24);
  const titleFacts = [...new Set(bits)]
    .filter((text) => !EXCLUSION.test(text) && !conflicts(text) && !(lidConflict && /nắp /iu.test(text)));
  const seen = new Set(titleFacts.map(signature));
  const titleKey = signature(title);
  const ranked = [];
  const held = [];
  let skippedVariants = bits.some(conflicts);
  for (let { text, source } of rows) {
    if (EXCLUSION.test(text) || /^(?:sử dụng|bảo quản|hướng dẫn|thông tin sản phẩm|mô tả sản phẩm)$/iu.test(text)) continue;
    if (conflicts(text)) {
      skippedVariants = true;
      continue;
    }
    if (lidConflict && /nắp (?:bằng )?(?:inox|kính)/iu.test(text)) {
      // Retain an independently stated vent, never the promise that it prevents overflow.
      const vent = text.match(/(?<!không )có lỗ (?:thoát|thông) khí/iu);
      if (!vent) continue;
      text = "Nắp " + vent[0];
    }
    if (/^(?:bề mặt )?nắp có lỗ (?:thông|thoát) khí/iu.test(text)) {
      text = text.match(/^(?:bề mặt )?nắp có lỗ (?:thông|thoát) khí/iu)[0];
    }
    if (/^đáy cấu tạo \d+ lớp /iu.test(text)) text = text.match(/^đáy cấu tạo \d+ lớp/iu)[0];
    const key = signature(text.replace(/^(?:chất liệu|kích thước|dung tích)\s*:\s*/iu, ""));
    const identity = /^(?:bề mặt )?nắp có lỗ (?:thông|thoát) khí/iu.test(text) ? "vent" : key;
    if (!key || seen.has(identity) || titleKey === key) continue;
    seen.add(identity);
    if (AD.test(text) || /không độc hại|vô hại|chúng tôi mang đến|^ấm cao hơn|an toàn và lành mạnh/iu.test(text) || text.length > 420) {
      held.push(text.slice(0, 150));
      continue;
    }
    // Drop generic promotional tails but keep the original action and conditions.
    text = text.replace(/,\s*bảo vệ đôi tay của bạn và giúp việc nấu ăn.+$/iu, "")
      .replace(/:\s*sử dụng yên tâm, tích hợp sẵn$/iu, "");
    ranked.push({ text, source, score: relevance(text), role: featureRole(text) });
  }
  if (skippedVariants) cautions.push("Trang có nhiều số đo hoặc số lượng. Chỉ dùng kích cỡ, số lượng của phân loại đã chọn.");
  ranked.sort((a, b) => b.score - a.score);
  const points = [];
  let remaining = 3200;
  for (const { text, source, role } of ranked) {
    if (points.length >= 20 || text.length > remaining) continue;
    points.push({ text, source, role: role || featureRole(text) });
    remaining -= text.length;
  }
  // Never leave the writer with 0 points when the listing still has usable description.
  // (Aggressive AD/length filters used to empty points → GPT fell back to title + photos only.)
  if (!points.length && description) {
    for (const text of splitClaims(description)) {
      if (points.length >= 12) break;
      if (text.length < 12 || text.length > 360) continue;
      if (NOISE.test(text) || AD.test(text) || conflicts(text)) continue;
      if (EXCLUSION.test(text)) continue;
      const key = signature(text);
      if (!key || seen.has(key) || titleKey === key) continue;
      seen.add(key);
      points.push({ text, source: "Mô tả shop", role: featureRole(text) });
    }
  }
  if (!points.length && description.trim().length >= 40) {
    cautions.push("Mô tả chưa có điểm bán rõ. Chỉ dùng dữ kiện chắc chắn từ tên và phân loại.");
  }
  return {
    titleFacts,
    points,
    held,
    cautions,
    omitted: Math.max(0, ranked.length - points.length),
    lidConflict,
    hasDescription: description.trim().length >= 40,
    descriptionChars: description.trim().length,
  };
}
