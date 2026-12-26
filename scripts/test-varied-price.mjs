// v3.8.x: varied, truthful spoken price styles ("chưa tới", "khoảng", "gần", "hơn ... một xíu" ...) and "AI tự chọn" says the price once.
import assert from "node:assert/strict";
import { spokenPriceStyles, pickSpokenPriceStyle, colloquialPriceWords, priceStyleFamily, familyOfSpokenStyle, recentPriceFamilies } from "../src/core/voice-price.js";
import { buildNarrationRequest, reviewPack, spokenPriceAmounts } from "../src/core/content-engine.js";
import { buildDirectorPrompts } from "../src/core/director-scenes.js";

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const texts = (p) => spokenPriceStyles(p).map((o) => o.text);

const bbq = texts("₫142.000");
for (const want of ["chưa tới trăm rưỡi", "chưa đến trăm rưỡi", "gần trăm rưỡi", "khoảng trăm tư", "tầm trăm tư",
  "hơn trăm tư một xíu", "nhỉnh trăm tư chút xíu", "loanh quanh trăm tư mấy", "chỉ độ trăm tư thôi á", "mới có tầm hơn trăm tư"]) {
  ok(bbq.includes(want), "142k has style: " + want + " (got " + bbq.join(" | ") + ")");
}
ok(new Set(spokenPriceStyles("₫142.000").map((o) => o.style)).size >= 6, "142k rotates across many styles");
ok(texts("₫89.000").includes("chưa tới một trăm"), "89k -> chưa tới một trăm");
ok(texts("₫189.000").includes("chưa đến hai trăm"), "189k -> chưa đến hai trăm");
ok(texts("₫95.000").includes("gần một trăm"), "95k -> gần một trăm");
ok(texts("₫215.000").includes("nhỉnh hai trăm chút xíu"), "215k -> nhỉnh hai trăm chút xíu");
ok(colloquialPriceWords(150000) === "trăm rưỡi" && colloquialPriceWords(140000) === "trăm tư", "colloquial trăm rưỡi / trăm tư");

// Truthfulness: never a ceiling at or below the real price, never "gần" a mark far above, no dry "nghìn đồng".
const words = { "linh": 0, "lẻ": 0, "một": 1, "hai": 2, "ba": 3, "bốn": 4, "tư": 4, "năm": 5, "sáu": 6, "bảy": 7, "tám": 8, "chín": 9, "mười": 10 };
function mark(text) {
  let s = text.replace(/^(chưa tới|chưa đến|gần|khoảng|tầm|chỉ độ|mới có tầm|loanh quanh|hơn|nhỉnh) /, "").replace(/ (một xíu|chút xíu|thôi á|mấy)$/, "");
  s = s.replace(/^hơn /, "");
  if (s === "một cành") return 100;
  if (s === "cành rưỡi") return 150;
  const tri = s.match(/^(\S+) triệu(?: (rưỡi|.*))?$/);
  if (tri) {
    let v = words[tri[1]] * 1000;
    if (tri[2] === "rưỡi") v += 500; else if (tri[2]) { const m = tri[2].match(/(\S+) trăm/); v += words[m[1]] * 100; }
    return v;
  }
  const m = s.match(/^(?:(\S+) )?trăm(?: (\S+))?$|^(\S+) mươi(?: (\S+))?$/);
  if (!m) { const t = s.match(/^mười(?: (\S+))?$/); if (t) return 10 + (t[1] === "lăm" ? 5 : t[1] ? words[t[1]] : 0); return NaN; }
  if (m[3]) { let v = words[m[3]] * 10; if (m[4] === "lăm") v += 5; else if (m[4]) v += words[m[4]]; return v; }
  let v = (m[1] ? words[m[1]] : 1) * 100;
  if (m[2] === "rưỡi") v += 50; else if (m[2] === "mười") v += 10; else if (m[2]) v += words[m[2]] * 10;
  return v;
}
for (let k = 15; k <= 990; k += 1) {
  const shown = "₫" + k + ".000";
  for (const { style, text } of spokenPriceStyles(shown)) {
    ok(!/nghìn đồng|ngàn đồng|đồng/.test(text), "no dry reading: " + text);
    const v = mark(text);
    ok(Number.isFinite(v), "parse " + text);
    if (["chưa tới", "chưa đến", "gần"].includes(style)) ok(v > k, shown + " ceiling must be above price: " + text);
    if (style === "gần") ok((v - k) * 100 <= k * 8, shown + " gần must be close: " + text);
    if (["hơn một xíu", "nhỉnh chút xíu"].includes(style)) ok(v < k && (k - v) * 100 <= k * 8, shown + " hơn must be just below: " + text);
    if (style === "loanh quanh") ok(k >= v && k < v + 10, shown + " loanh quanh range: " + text);
    if (["khoảng", "tầm", "chỉ độ", "mới có tầm"].includes(style)) ok(Math.abs(v - k) * 100 <= k * 6, shown + " khoảng close: " + text);
  }
}
ok(!texts("₫142.000").some((t) => /một trăm|trăm$/.test(t) && /chưa|gần/.test(t)), "142k never 'chưa tới một trăm'");

function priceFail(line, shown) {
  const product = { title: "Bếp nướng", price: shown, priceDisplay: shown, skus: [{ name: "Mặc định", price: shown, priceSource: "sku" }] };
  return reviewPack({
    productName: product.title, format: "hybrid", hook: line,
    scenes: [{ start: 0, end: 8, visual: "bếp", dialogue: line }],
    seenInImages: ["bếp"], priceModeRequested: "auto",
  }, product, []).some((note) => note.item === "Giá" && note.status === "fail");
}
ok(spokenPriceAmounts("chưa tới trăm rưỡi")[0] === 150000, "trăm rưỡi is 150k");
ok(spokenPriceAmounts("khoảng trăm tư")[0] === 140000, "trăm tư is 140k");
ok(spokenPriceAmounts("chỉ độ một triệu một trăm ngàn thôi á")[0] === 1100000, "chỉ độ keeps the million mark");
for (const shown of ["₫35.000", "₫89.000", "₫95.000", "₫142.000", "₫189.000", "₫215.000", "₫1.057.000"]) {
  for (const { text } of spokenPriceStyles(shown)) {
    const line = "Mẫu này " + text + ", xem trong giỏ nha.";
    ok(!priceFail(line, shown), shown + " accepts " + text);
  }
}
ok(!priceFail("Treo được mấy chục cái luôn mà chưa tới hai trăm ngàn.", "₫189.000"), "mấy chục cái is a count, not a price");
ok(!priceFail("Chỉ độ một triệu một trăm ngàn thôi á, xem giỏ nha.", "₫1.057.000"), "chỉ độ within 6% is truthful");
ok(!priceFail("Nhỉnh một triệu chút xíu, xem giỏ nha.", "₫1.057.000"), "nhỉnh just above the million mark");
ok(!priceFail("Khoảng một trăm bốn mươi ngàn, xem giỏ nha.", "₫142.000"), "khoảng 140k is within 6% of 142k");
ok(priceFail("Chỉ tầm mấy k thôi.", "₫142.000"), "mấy k is still a wrong price");
ok(priceFail("Chưa tới một trăm tám mươi ngàn thôi.", "₫189.000"), "ceiling below the SKU still fails");
ok(priceFail("Năm mươi ngàn thôi các bác.", "₫115.000"), "a far exact price still fails");
ok(spokenPriceStyles("").length === 0 && pickSpokenPriceStyle("") === "", "no verified price -> no spoken line");

// Rotation
const seen = new Set();
for (let i = 0; i < 10; i++) seen.add(pickSpokenPriceStyle("₫142.000", () => i / 10));
ok(seen.size >= 6, "pickSpokenPriceStyle rotates: " + [...seen].join(" | "));

ok(priceStyleFamily("Nguyên bộ năm cái mà tầm chín mươi ngàn thôi á!") === "tầm", "gold towel VO is tầm family");
ok(priceStyleFamily("Nhỏ gọn vậy mà chỉ độ ba trăm thôi á!") === "tầm", "chỉ độ … thôi á is tầm family");
ok(priceStyleFamily("Bình giữ nhiệt tầm hai trăm thôi á.") === "tầm", "tầm … thôi á on flask");
ok(priceStyleFamily("chưa tới trăm rưỡi") === "chưa tới" && priceStyleFamily("chưa đến hai trăm") === "chưa tới", "chưa tới / chưa đến");
ok(priceStyleFamily("gần trăm rưỡi") === "gần", "gần family");
ok(priceStyleFamily("hơn trăm tư một xíu") === "hơn" && priceStyleFamily("nhỉnh hai trăm chút xíu") === "hơn", "hơn / nhỉnh family");
ok(priceStyleFamily("loanh quanh trăm tư mấy") === "loanh quanh", "loanh quanh family");
ok(priceStyleFamily("mới có tầm hơn trăm tư") === "tầm" && priceStyleFamily("khoảng trăm tư") === "tầm", "khoảng / mới có tầm stay in tầm family");
ok(priceStyleFamily("Khăn thấm nước tốt mà lau cũng không bị dính lông.") === "", "no false price family on product copy");
for (const row of spokenPriceStyles("₫142.000")) {
  ok(["chưa tới", "gần", "tầm", "hơn", "loanh quanh"].includes(familyOfSpokenStyle(row)), row.style + " maps to a family");
}

const threeTam = [
  { at: "2026-12-22T12:00:00Z", dialogue: "Nguyên bộ năm cái mà tầm chín mươi ngàn thôi á!" },
  { at: "2026-12-22T11:00:00Z", dialogue: "Bình giữ nhiệt tầm hai trăm thôi á." },
  { at: "2026-12-22T10:00:00Z", dialogue: "Đèn pin tầm một trăm thôi á, bấm giỏ nha." },
];
ok(recentPriceFamilies(threeTam, 3).join() === "tầm", "three tầm videos collapse to one avoided family");
const mixed = [
  { dialogue: "Đèn pin tầm một trăm thôi á." },
  { dialogue: "Bình này gần hai trăm, xem giỏ nha." },
  { dialogue: "Chảo chưa tới trăm rưỡi, bấm giỏ nha." },
];
ok(JSON.stringify(recentPriceFamilies(mixed, 3)) === JSON.stringify(["tầm", "gần", "chưa tới"]), "remembers last 3 distinct families");

const avoided = new Set();
for (let i = 0; i < 20; i++) avoided.add(priceStyleFamily(pickSpokenPriceStyle("₫142.000", () => i / 20, ["tầm"])));
ok(!avoided.has("tầm") && avoided.size >= 3, "avoid tầm family: " + [...avoided].join(", "));
ok(priceStyleFamily(pickSpokenPriceStyle("₫100.000", () => 0, ["tầm"])) === "tầm", "exact round falls back when every style is blocked");

// Writer request
const product = { title: "Bếp nướng BBQ gấp gọn", priceDisplay: "₫142.000", skus: [{ name: "Mặc định", price: "₫142.000", priceSource: "sku" }] };
const pkt = (settings, p = product, history = []) => {
  const b = buildNarrationRequest({ model: "gpt-6.2-sol", product: p, settings: { duration: 30, ...settings }, history });
  return JSON.parse(b.input[1].content.find((c) => c.type === "input_text" || c.type === "text").text);
};
const auto = pkt({ priceMode: "auto" });
ok(auto.variety.priceLine && bbq.includes(auto.variety.priceLine), "auto picks a varied spoken price line: " + auto.variety.priceLine);
ok(/Nhắc giá ĐÚNG MỘT LẦN/.test(auto.price.rule), "auto requires exactly one price mention");
ok(!/Có thể bỏ giá/.test(auto.price.rule), "auto no longer allows dropping the price");
ok(/không bịa giá gạch/.test(auto.price.rule) && /miễn ship/.test(auto.price.rule), "auto keeps fake-sale/freeship ban");
const none = pkt({ priceMode: "no_price" });
ok(!none.variety.priceLine && /Không nhắc giá/.test(none.price.rule), "Bỏ giá stays silent");
const exact = pkt({ priceMode: "exact_price" });
ok(!exact.variety.priceLine && /đọc đúng số tiền/.test(exact.price.rule) && exact.price.shown === "₫142.000", "Đọc giá chính xác keeps exact price");
const soft = pkt({ priceMode: "soft_price" });
ok(/chưa tới/.test(soft.price.spokenPhrase), "soft_price unchanged: " + soft.price.spokenPhrase);
const unverified = pkt({ priceMode: "auto" }, { title: "Bếp nướng BBQ", priceDisplay: "", skus: [{ name: "A" }, { name: "B" }] });
ok(!unverified.variety.priceLine && !/Nhắc giá ĐÚNG MỘT LẦN/.test(unverified.price.rule), "unverified price is never invented");

const skipped = pkt({ priceMode: "auto" }, product, threeTam);
ok(priceStyleFamily(skipped.variety.priceLine) !== "tầm", "writer skips recent tầm mold: " + skipped.variety.priceLine);
ok(skipped.recentPriceStyles.includes("tầm") && skipped.variety.avoidPriceStyles.includes("tầm"), "packet lists recent tầm family");
ok(/cấm lặp/.test(skipped.price.rule) && /đúng cụm/.test(skipped.price.rule), "price rule locks the chosen mold");
ok(/Không chép khuôn giá/.test(JSON.stringify(buildNarrationRequest({ model: "gpt-6.2-sol", product, settings: { duration: 30 } }))), "gold towel does not leak tầm mold to other SKUs");

// Director gets the same guide when used.
const d = JSON.stringify(buildDirectorPrompts(product, { priceGuide: "Nhắc giá ĐÚNG MỘT LẦN" }));
ok(d.includes("priceGuide"), "director prompt can carry price guide");
console.log("varied spoken price styles OK: " + checks + " checks");
