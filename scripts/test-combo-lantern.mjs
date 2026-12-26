import assert from "node:assert/strict";
import { detectPack } from "../src/core/combo-pack.js";
import { buildNarrationRequest, buildNarrationExpandRequest, assembleLocalPack, prepareNarration, reviewPack, resolvePriceMode } from "../src/core/content-engine.js";

let checks = 0;
const title = "[Combo 2 Cái] Đèn Lồng Điện Xoay 360 Độ Trang Trí Lễ Tết";
const P = "₫370.500";
const shapes = {
  none: undefined,
  default: [{ name: "Mặc định", price: P, priceSource: "sku" }],
  colors: [{ name: "Đỏ chữ Phúc", price: P, priceSource: "sku" }, { name: "Đỏ chữ Tài", price: P, priceSource: "sku" }],
  sizes: [{ name: "Đèn 80cm", price: P, priceSource: "sku" }, { name: "Đèn 100cm", price: P, priceSource: "sku" }],
};
for (const [k, skus] of Object.entries(shapes)) {
  const product = { title, priceDisplay: P, sold: "7.1K đã được bán", ...(skus ? { skus } : {}) };
  for (const sel of [{ usePagePrice: true }, ...(skus ? [{ skuIndex: 0 }] : [])]) {
    assert.equal(detectPack(product, { skuName: sel.skuIndex != null ? skus[sel.skuIndex].name : "", usePagePrice: !!sel.usePagePrice })?.label, "combo 2 cái", k); checks++;
    const settings = { format: "hybrid", duration: 30, writerPhotos: true, priceMode: "auto", ...sel };
    const req = buildNarrationRequest({ product, settings, character: { images: ["f"] }, images: [] });
    const dev = req.input.find((m) => m.role === "developer").content;
    assert.match(dev, /LƯU Ý SỐ LƯỢNG: giá này là của combo 2 cái/, k + " " + JSON.stringify(sel) + ": combo rule in developer instructions"); checks++;
    assert.match(dev, /Bắt buộc nhắc số lượng này trong câu nói giá/); checks++;
    const packet = JSON.parse(req.input[1].content[0].text);
    assert.match(packet.price.rule, /^LƯU Ý SỐ LƯỢNG: giá này là của combo 2 cái/, k + ": combo rule leads price.rule"); checks++;
    assert.match(packet.price.rule, /BẮT BUỘC gắn số lượng/); checks++;
    const expand = buildNarrationExpandRequest({ writer: req, shortScripts: {} });
    assert.match(expand.input.find((m) => m.role === "developer").content, /LƯU Ý SỐ LƯỢNG/); checks++;
  }
}
// Variants that state pack counts still block the title when nothing is selected.
assert.equal(detectPack({ title, priceDisplay: P, skus: [{ name: "1 cái" }, { name: "Combo 2 cái" }] }, {}), null); checks++;
assert.equal(detectPack({ title, skus: [{ name: "Combo 2 cái" }, { name: "Combo 4 cái" }] }, {}), null); checks++;
assert.equal(detectPack({ title, skus: [{ name: "1 cái" }, { name: "Đỏ" }] }, {}), null); checks++;
assert.equal(detectPack({ title, skus: [{ name: "1 cái" }, { name: "Combo 2 cái" }] }, { skuName: "1 cái", skuIndex: 0 }), null); checks++;

// Review flags the real t87u script.
const script = [
  "Trời ơi, một góc nhà mà lên đèn cái là ra Tết liền các bác!",
  "Em chỉ các bác cái đèn lồng điện này nè.",
  "Đèn tự xoay tròn, màu cũng tự đổi luôn.",
  "Đèn nháy từ trên xuống dưới, vòng quanh thân cũng sáng.",
  "Treo cạnh mảng tường trống, ánh màu hắt ra nhìn vui mắt ghê.",
  "Kiểu đèn vừa xoay vừa đổi màu thế này giá gần bốn trăm á.",
  "Các bác thích treo Tết thì bấm giỏ hàng góc trái em ghim nha.",
];
for (const [k, skus] of Object.entries(shapes)) {
  const product = { title, priceDisplay: P, ...(skus ? { skus } : {}) };
  const settings = { format: "hybrid", duration: 30, writerPhotos: true, priceMode: "auto", usePagePrice: true };
  const price = resolvePriceMode(product, "auto", { skuIndex: "", usePagePrice: true });
  const ctx = { product, settings, price, character: { images: ["face"] }, images: [{ dataUrl: "x" }] };
  const build = (lines) => {
    const raw = JSON.stringify({ scripts: { direct: lines.join(" ") }, buyerNeed: "Trang trí", sellingPoint: "Xoay", sceneGoals: lines.map((l) => ({ phrase: l.split(" ").slice(0, 4).join(" "), visual: "The lantern is visible.", spoken: "voiceover" })), direction: { productLabel: "Đèn lồng" } });
    return assembleLocalPack(prepareNarration(raw, ctx, "direct"), ctx);
  };
  assert.match(reviewPack(build(script), product, []).map((n) => n.note).join(" | "), /Giá này là combo 2 cái nhưng thoại chưa nhắc số lượng combo/, k + ": review flags t87u"); checks++;
  const said = script.map((l) => l.replace("thế này giá gần", "thế này cả combo 2 cái giá gần"));
  assert.doesNotMatch(reviewPack(build(said), product, []).map((n) => n.note).join(" | "), /chưa nhắc số lượng combo/, k + ": quiet when combo said"); checks++;
}
console.log("Combo lantern passed:", checks, "checks");
