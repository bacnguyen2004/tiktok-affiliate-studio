import assert from "node:assert/strict";
import { scanPackText, detectPack, comboPriceInstruction, mentionsPack, comboMissingNote } from "../src/core/combo-pack.js";
import { assembleLocalPack, prepareNarration, reviewPack, resolvePriceMode, buildNarrationRequest } from "../src/core/content-engine.js";
import { buildGptWebPrompt, buildGptProjectPayload } from "../src/core/gpt-web.js";

let checks = 0;
const lantern = { title: "Đèn lồng xoay Tết", priceDisplay: "₫375.000", skus: [
  { name: "Combo 2 đèn lồng đỏ", price: "₫375.000", priceSource: "sku" },
  { name: "1 cái", price: "₫199.000", priceSource: "sku" },
] };

// Selected SKU "Combo 2 đèn lồng đỏ" -> combo 2, and the price instruction carries it.
const combo = detectPack(lantern, { skuName: "Combo 2 đèn lồng đỏ", skuIndex: 0 });
assert.equal(combo?.count, 2); assert.equal(combo.label, "combo 2"); checks++;
const req = JSON.stringify(buildNarrationRequest({ product: lantern, settings: { format: "hybrid", duration: 30, priceMode: "auto", skuIndex: 0 }, character: { images: ["f"] }, images: [] }));
assert.match(req, /LƯU Ý SỐ LƯỢNG: giá này là của combo 2/); checks++;
assert.match(req, /gắn số lượng này ngay vào câu giá/); checks++;
for (const build of [buildGptWebPrompt, buildGptProjectPayload]) {
  assert.match(build({ product: lantern, duration: 30, priceMode: "auto", skuName: "Combo 2 đèn lồng đỏ", skuPrice: "₫375.000" }), /giá này là của combo 2/); checks++;
  assert.doesNotMatch(build({ product: lantern, duration: 30, priceMode: "auto", skuName: "1 cái", skuPrice: "₫199.000" }), /LƯU Ý SỐ LƯỢNG/); checks++;
  assert.doesNotMatch(build({ product: lantern, duration: 30, priceMode: "no_price", skuName: "Combo 2 đèn lồng đỏ", skuPrice: "₫375.000" }), /LƯU Ý SỐ LƯỢNG/); checks++;
}
const singleReq = JSON.stringify(buildNarrationRequest({ product: lantern, settings: { format: "hybrid", duration: 30, priceMode: "auto", skuIndex: 1 }, character: { images: ["f"] }, images: [] }));
assert.doesNotMatch(singleReq, /LƯU Ý SỐ LƯỢNG/); checks++;

// Selected SKU "1 cái" on a title listing "(1 cái / Combo 2)" must not report combo 2.
const mixedTitle = { title: "Đèn lồng xoay Tết (1 cái / Combo 2)", skus: [{ name: "1 cái" }, { name: "Combo 2" }] };
assert.equal(detectPack(mixedTitle, { skuName: "1 cái", skuIndex: 0 }), null); checks++;
assert.equal(detectPack({ ...mixedTitle, skus: [{ name: "1 cái" }] }, { skuName: "1 cái" }), null); checks++;
assert.equal(detectPack(mixedTitle, { skuName: "Combo 2", skuIndex: 1 })?.count, 2); checks++;

// Ambiguous titles with no SKU quantity: never guess.
assert.equal(detectPack({ title: "Đèn lồng xoay Tết Combo 2 / Combo 4", skus: [] }, {}), null); checks++;
assert.equal(detectPack({ title: "Đèn lồng xoay Tết Combo 2, 3, 5", skus: [] }, {}), null); checks++;
// Color-only SKUs keep the title combo; mixed "1 cái / Combo 2" without a pick stays unknown.
assert.equal(detectPack({ title: "Đèn lồng xoay Tết Combo 2", skus: [{ name: "Đỏ" }, { name: "Vàng" }] }, {})?.count, 2); checks++;
assert.equal(scanPackText("Đèn lồng xoay Tết (1 cái / Combo 2)")?.kind, "ambiguous"); checks++;

// Bracketed shop title "[Combo 2 Cái] …" must stay a combo even with color SKUs and no pick.
const tagged = { title: "[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ Trang Trí Lễ Tết", priceDisplay: "₫370.500", skus: [
  { name: "Đỏ", price: "₫370.500", priceSource: "sku" },
  { name: "Vàng", price: "₫370.500", priceSource: "sku" },
] };
assert.equal(detectPack(tagged, {})?.count, 2); checks++;
assert.equal(detectPack(tagged, { skuName: "Đỏ" })?.label, "combo 2 cái"); checks++;
const taggedReq = JSON.stringify(buildNarrationRequest({ product: tagged, settings: { format: "hybrid", duration: 30, priceMode: "auto" }, character: { images: ["f"] }, images: [] }));
assert.match(taggedReq, /\[Combo 2 Cái\]/); checks++;
assert.match(taggedReq, /LƯU Ý SỐ LƯỢNG: giá này là của combo 2 cái/); checks++;
assert.match(taggedReq, /cả combo 2 cái /); checks++;
assert.match(taggedReq, /BẮT BUỘC gắn số lượng/); checks++;

// Towel set.
const towel = detectPack({ title: "Bộ 5 khăn tắm", skus: [] }, {});
assert.equal(towel?.count, 5); assert.match(towel.label, /^bộ 5/); checks++;

// False positives: specs, dimensions, models, years.
for (const title of ["Ấm siêu tốc 2.5L 1500W GD-ST20", "Chảo chống dính 24cm", "Bếp hồng ngoại 1 vùng nấu 2000W 3 chế độ",
  "Kệ bếp 3 tầng", "Nồi 2 lớp", "Máy xay 5 tốc độ", "Đèn trang trí 2026", "Máy 6 trong 1", "Nồi chiên 2 trong 1",
  "Bình 500ml", "Gạo 2kg", "Ổ cắm 220V", "Túi 20cm", "Quạt 3 cánh"]) {
  assert.equal(detectPack({ title, skus: [] }, {}), null, title); checks++;
}
assert.equal(detectPack({ title: "Bộ 24 món dao kéo", skus: [] }, {})?.count, 24); checks++;

// Pairs.
assert.equal(detectPack({ title: "Cặp đèn lồng", skus: [] }, {})?.count, 2); checks++;
assert.equal(detectPack({ title: "Đôi tất", skus: [] }, {})?.label, "đôi 2 cái"); checks++;
assert.match(comboPriceInstruction(detectPack({ title: "Cặp đèn lồng", skus: [] }, {})), /của cặp 2 cái/); checks++;

// Single unit.
assert.equal(detectPack({ title: "Bình giữ nhiệt 500ml 1 chiếc", skus: [] }, {}), null); checks++;
assert.equal(detectPack({ title: "Khăn tắm mua lẻ", skus: [] }, {}), null); checks++;

// Other pack patterns.
for (const [title, n] of [["Khăn giấy lốc 6", 6], ["Sữa thùng 12 hộp", 12], ["Tất x3", 3], ["Khẩu trang hộp 50 cái", 50], ["Set 10 tấm thảm", 10]]) {
  assert.equal(detectPack({ title, skus: [] }, {})?.count, n, title); checks++;
}

// Review note.
const missing = "Ơ đèn lồng xoay Tết này xinh ghê á! Giá chưa tới 380 ngàn thôi á. Bấm giỏ hàng nha.";
assert.match(comboMissingNote(missing, combo), /Giá này là combo 2 nhưng thoại chưa nhắc số lượng combo/); checks++;
for (const said of ["cả cặp 2 cái chưa tới 380 ngàn", "combo 2 mà chỉ độ ba trăm tám", "hai cái chưa tới 380 ngàn", "nguyên bộ combo", "lấy cả đôi luôn"]) {
  assert.equal(comboMissingNote("Đèn xinh lắm. " + said + " thôi á. Bấm giỏ nha.", combo), "", said); checks++;
}
const towelPack = detectPack({ title: "Bộ 5 khăn tắm", skus: [] }, {});
assert.equal(comboMissingNote("Nguyên bộ năm khăn tầm chín mươi ngàn.", towelPack), ""); checks++;
assert.ok(comboMissingNote("Khăn mềm lắm, tầm chín mươi ngàn.", towelPack)); checks++;

// Review integration.
const lines = ["Ơ đèn lồng xoay Tết này xinh ghê á!", "Treo lên là thấy không khí Tết liền.", "Đèn xoay nhẹ, nhìn lung linh lắm.", "Giá chưa tới 380 ngàn thôi á.", "Các bác thích thì bấm giỏ hàng góc trái nha."];
function review(product, skuIndex, script) {
  const settings = { format: "hybrid", duration: 30, writerPhotos: true, priceMode: "auto", skuIndex };
  const ctx = { product, settings, price: resolvePriceMode(product, settings.priceMode, settings), character: { images: ["face"] }, images: [{ dataUrl: "x" }] };
  const raw = JSON.stringify({ scripts: { direct: script.join(" ") }, buyerNeed: "Trang trí", sellingPoint: "Xoay", sceneGoals: script.map((l) => ({ phrase: l.split(" ").slice(0, 4).join(" "), visual: "The lantern is visible.", spoken: "voiceover" })), direction: { productLabel: "Đèn lồng" } });
  const pack = assembleLocalPack(prepareNarration(raw, ctx, "direct"), ctx);
  return reviewPack(pack, product, []).map((n) => n.note).join(" | ");
}
assert.match(review(lantern, 0, lines), /thoại chưa nhắc số lượng combo/); checks++;
assert.doesNotMatch(review(lantern, 1, lines), /số lượng combo/); checks++;
const said = lines.map((l) => l.replace("Giá chưa tới", "Cả cặp 2 cái chưa tới"));
const saidReview = review(lantern, 0, said);
assert.doesNotMatch(saidReview, /thoại chưa nhắc số lượng combo/); checks++;
assert.doesNotMatch(saidReview, /Trang không ghi combo/); checks++;
assert.doesNotMatch(review(lantern, 0, lines.map((l) => l.replace("Giá chưa tới", "Combo 2 cái chưa tới"))), /Trang không ghi combo/); checks++;

console.log("Combo price passed:", checks, "checks");
