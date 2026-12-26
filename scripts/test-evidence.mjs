import assert from "node:assert/strict";
import { salesEvidence, featureRole } from "../src/core/sales-evidence.js";
import { buildProductAnalysis } from "../src/core/gpt-web.js";
import { buildNarrationRequest, buildDirectorRequest, prepareNarration, resolvePriceMode } from "../src/core/content-engine.js";

const product = {
  title: "[HÀNG MỚI] Nồi lẩu inox nắp kính size 26cm. \uFFFCNồi lẩu inox dày dặn chắc chắn",
  priceDisplay: "₫7.999", priceOriginal: "₫79.000", sold: "5.4K đã được bán",
  skus: [{ name: "Nồi Lẩu 26cm", price: "₫7.999" }],
  seller: "Shop mẫu", brand: "Shop mẫu",
  descriptionRaw: "chào mừng bạn đến với shop chào mừng bạn đến với shop Xuất xứ : Việt Nam - Chất liệu : Inox - Nắp kính cường lực - Màu sắc : bạc inox - Dùng được trên bếp từ, bếp điện, bếp hồng ngoại - Chất liệu: inox cao cấp chống oxy hóa cực kỳ bền bỉ. - Bề mặt inox luôn sáng bóng. - Bề mặt nắp có lỗ thông khí, giúp cân bằng áp suất trong nồi và môi trường Nồi Lẩu được thiết kế kiểu dáng sang trọng, đẹp mắt. Đường kính 26 cm dùng nấu lẩu, canh, súp, xào, thích hợp trên bàn tiệc hay phục vụ gia đình 5-6 người ăn Nắp inox chịu lực tốt, có lỗ thoát khí chống trào Đáy cấu tạo 1 lớp hấp thụ và truyền nhiệt hiệu quả giúp nấu chín thức ăn nhanh Mẹo vệ sinh nồi inox an toàn - Dùng nước tẩy rửa trung tính. SỈ LIÊN HỆ #NOILAU hân hạnh được phục vụ các bạn",
};
const settings = { duration: 15, priceMode: "soft_price", usePagePrice: true };
const context = { product, settings };
const writer = buildNarrationRequest(context);
const packetOf = (body) => JSON.parse(body.input[1].content[0].text);
const packet = packetOf(writer);
const evidence = salesEvidence(product, packet.selectedSku);
assert.equal(packet.price.spokenPhrase, "chưa tới tám ngàn");
assert.equal(packet.product.salesLine, "hơn năm ngàn lượt bán");
assert.deepEqual(packet.product.points, evidence.points);
assert.ok(Array.isArray(packet.product.mainPoints) && Array.isArray(packet.product.sidePoints));
assert.equal(evidence.lidConflict, true);
assert.match(packet.product.cautions[0], /nắp kính và nắp inox/);
assert.match(evidence.points[0].text, /nấu lẩu, canh, súp, xào.*5-6 người/);
assert.ok(evidence.points.every((point) => point.source === "Mô tả shop"));
assert.ok(evidence.held.some((line) => line.includes("chống oxy hóa")));
const points = evidence.points.map((row) => row.text).join("\n");
assert.match(points, /bếp từ/);
assert.match(points, /lỗ thông khí/);
assert.match(points, /Đáy cấu tạo 1 lớp/);
assert.doesNotMatch(points, /nắp (?:inox|kính)/iu);
assert.doesNotMatch(JSON.stringify(packet.product), /chào mừng|cực kỳ|liên hệ|vệ sinh|hân hạnh|luôn sáng bóng|\uFFFC|chống trào/iu);
const web = buildProductAnalysis({ product });
assert.match(web, /canh, súp/);
assert.doesNotMatch(web, /Shop mẫu · Shop mẫu|hân hạnh|chào mừng/iu);
assert.deepEqual(writer.text.format.schema.properties.scripts.required, ["direct"]);

const many = {
  title: "Túi vải hai ngăn", specs: "Màu sắc: xanh đen",
  descriptionRaw: Array.from({ length: 40 }, (_, i) => "Mã màu thứ " + i).join("\n") +
    "\nMàu sắc: xanh đen\nCó ngăn đựng laptop 14 inch.\nCó ngăn đựng laptop 14 inch!\nLiên hệ Zalo 0900000000\nKhông kèm dây đeo.",
};
const long = salesEvidence(many);
assert.equal(long.points.length, 20);
assert.ok(long.omitted > 0);
assert.match(long.points[0].text, /ngăn đựng laptop/);
assert.equal(long.points.filter((row) => row.text.includes("laptop")).length, 1);
assert.equal(long.points.filter((row) => row.text.includes("xanh đen")).length, 1);
assert.ok(long.points.some((row) => row.source === "Thông số"));
assert.doesNotMatch(JSON.stringify(long.points), /Zalo|dây đeo/);
assert.deepEqual(packetOf(buildNarrationRequest({product: many})).product.notIncluded, ["dây đeo"]);
const sizes = { title: "Túi 22cm và 26cm", description: "Mẫu 22 cm có thêm túi. Mẫu 26cm có ngăn kéo." };
const one = salesEvidence(sizes, "Mẫu 26cm");
assert.deepEqual(one.titleFacts, ["26cm"]);
assert.doesNotMatch(JSON.stringify(one.points), /22/);
assert.equal(one.cautions.length, 1);
assert.equal(resolvePriceMode({ ...product, skus: [{name: "A"}, {name: "B"}] }, "auto", {usePagePrice:true}).speak, "faithful");
assert.equal(resolvePriceMode({ ...product, skus: [{name: "A"}, {name: "B"}] }, "exact_price", {usePagePrice:true}).shown, "₫7.999");
assert.match(resolvePriceMode({ ...product, skus: [{name: "A"}, {name: "B"}] }, "soft_price", {usePagePrice:true}).phrase, /chưa tới tám ngàn/);
for (const mode of ["auto", "soft_price", "exact_price"]) {
  assert.equal(resolvePriceMode({ ...product, priceDisplay: "₫7.999 - ₫79.000" }, mode, {usePagePrice:true}).speak, "none");
}
const raw = (scripts) => JSON.stringify({ buyerNeed: "Nấu được gì?", sellingPoint: "Nồi 26cm", scripts });
const direct = ["Chưa tới tám ngàn cho nồi lẩu inox.", "Cỡ hai mươi sáu phân, cả nồi với nắp đi chung một bộ.", "Coi đúng mẫu trong giỏ nha."];
const conversation = ["Nồi này có nắp luôn hả?", "Có luôn, chưa tới tám ngàn cho nồi lẩu kèm nắp.", "Xem giá ở giỏ nha."];
const benefit = ["Nấu canh ngày thường, cuối tuần nấu lẩu.", "Chưa tới tám ngàn cho cái nồi inox, nấu súp cũng được luôn.", "Vô giỏ xem nồi nha."];
const all = prepareNarration(raw({direct, conversation, benefit}), context);
assert.equal(Object.keys(all.voiceOptions).length, 3);
const duplicate = prepareNarration(raw({direct, conversation, benefit: ["Mua gì?", direct[1], "Coi ở giỏ nha."]}), context);
assert.equal(Object.keys(duplicate.voiceOptions).length, 2);
const shorter = [direct[0], direct[2]];
const preferred = prepareNarration(raw({ direct: shorter, conversation, benefit }), {
  product, settings: { ...settings, hook: "question" },
});
assert.equal(preferred.voiceChoice, "conversation");
assert.deepEqual(preferred.scenes.map(({ dialogue }) => dialogue), conversation);
assert.equal(preferred.voiceOptions.direct.length, conversation.length);
assert.equal(preferred.voiceOptions.direct.at(-1), shorter.at(-1));
const bad = ["Nắp kính nhìn xuyên được.", "Mở giỏ coi nha."];
const safe = prepareNarration(raw({direct: bad, conversation, benefit}), context);
assert.deepEqual(Object.keys(safe.voiceOptions).sort(), ["benefit", "conversation"]);
assert.throws(() => prepareNarration(raw({direct: bad, conversation: bad, benefit: bad}), context), /mâu thuẫn/);
const director = packetOf(buildDirectorRequest(context, safe));
assert.deepEqual(director.product.points, evidence.points);
assert.deepEqual(director.lockedLines.map(({dialogue}) => dialogue), safe.voiceOptions[safe.voiceChoice]);
assert.equal(director.scripts, undefined);

assert.equal(featureRole("Có móc treo và dây treo tiện móc balo"), "side");
assert.equal(featureRole("Đèn pin siêu sáng COB sạc USB-C"), "main");
assert.equal(featureRole("Nam châm đáy hít sắt"), "side");
const light = {
  title: "Đèn pin siêu sáng COB sạc USB",
  priceDisplay: "₫99.000",
  skus: [{ name: "Đen", price: "₫99.000", priceSource: "sku" }],
  descriptionRaw: "Chiếu xa mạnh, đèn COB hông sáng đều. Sạc cổng USB-C. Có dây treo tiện móc balo. Nam châm đáy hít được sắt.",
};
const lightEv = salesEvidence(light);
assert.ok(lightEv.points.some((p) => p.role === "side" && /dây treo|nam châm/i.test(p.text)));
assert.ok(lightEv.points.some((p) => (p.role || "main") === "main" && /COB|USB|chiếu/i.test(p.text)));
const lightReq = buildNarrationRequest({ product: light, settings: { duration: 30, priceMode: "auto" } });
const lightPack = packetOf(lightReq);
assert.ok(lightPack.product.sidePoints.some((p) => /dây treo|nam châm/i.test(p.text)));
assert.ok(lightPack.product.mainPoints.some((p) => /COB|USB|chiếu/i.test(p.text)));
assert.match(JSON.stringify(lightReq), /tính năng phụ/);
const lightWeb = buildProductAnalysis({ product: light });
assert.match(lightWeb, /Tính năng phụ/);
assert.match(lightWeb, /Điểm chính/);

console.log("Ranked evidence, conflicting lids, late facts, SKU checks and three script choices passed");
