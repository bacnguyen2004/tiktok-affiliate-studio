import assert from "node:assert/strict";
import { apiSystemPrompt, DEFAULT_GPT_WEB_SYSTEM, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { pricePhrase, soldPhrase } from "../src/core/voice-price.js";
import { voiceBitsFromTitle } from "../src/core/product-parser.js";
import { reviewPack, selectVoice, applyVoicePrice, resolvePriceMode, spokenPriceAmounts, buildNarrationRequest, parsePack, renderMasterPrompt } from "../src/core/content-engine.js";
import { countSpeech, readTimelineSpeech, replaceTimelineSpeech, splitVoice, voiceFeedback } from "../src/core/sales-voice.js";

assert.deepEqual(spokenPriceAmounts("một triệu không trăm năm mươi bảy ngàn"), [1057000]);
assert.deepEqual(spokenPriceAmounts("một trăm mười lăm nghìn"), [115000]);
assert.deepEqual(spokenPriceAmounts("giá 189k"), [189000]);
assert.deepEqual(spokenPriceAmounts("chín mươi mốt ngàn"), [91000]);
assert.deepEqual(spokenPriceAmounts("dung tích một ngàn ml, giá gần một trăm ngàn"), [100000]);
const pot = { title: "Ấm trà 1000ML", priceDisplay: "₫95.000" };
const potPack = { scenes: [{ dialogue: "Ấm một ngàn ml, giá gần một trăm ngàn, các bác rót trà nha." }], priceModeRequested: "soft_price", usePagePrice: true };
assert.equal(reviewPack(potPack, pot, []).some((note) => note.item === "Giá" && note.status === "fail"), false);
assert.deepEqual(voiceBitsFromTitle("Ấm Siêu Tốc 2.5L GD-ST20 Công Suất 1500W, Bình Đun Nước Siêu Tốc"), ["2.5L", "1500W"]);
assert.deepEqual(voiceBitsFromTitle("Nồi Chiên Không Dầu 5L"), ["5L"]);
assert.deepEqual(spokenPriceAmounts("Ấm 2.5 lít, công suất một ngàn năm trăm w, giá chưa tới một trăm hai mươi ngàn."), [120000]);
assert.deepEqual(spokenPriceAmounts("công suất một ngàn năm trăm, bán được hơn chín mươi ngàn, chưa tới một trăm hai mươi ngàn"), [120000]);
assert.deepEqual(spokenPriceAmounts("hơn bảy ngàn đánh giá, chưa tới một trăm hai mươi ngàn"), [120000]);
const kettle = { title: "Ấm Siêu Tốc 2.5L GD-ST20 Công Suất 1500W", priceDisplay: "₫115.000" };
const kettlePack = {
  scenes: [{ dialogue: "Ấm hai lít rưỡi, công suất một ngàn năm trăm w, chưa tới một trăm hai mươi ngàn. Bán được hơn chín mươi ngàn rồi. Các bác coi trong giỏ nha." }],
  priceModeRequested: "soft_price",
  usePagePrice: true,
};
assert.equal(reviewPack(kettlePack, kettle, []).some((note) => note.item === "Giá" && note.status === "fail"), false);
assert.equal(reviewPack({
  scenes: [{ dialogue: "Ấm này năm mươi ngàn thôi các bác." }],
  priceModeRequested: "soft_price",
  usePagePrice: true,
}, kettle, []).some((note) => note.item === "Giá" && note.status === "fail"), true);
assert.deepEqual(spokenPriceAmounts("một trăm lẻ chín nghìn"), [109000]);
for (const [shown, expected] of [
  ["₫34.999", "chưa tới ba mươi lăm ngàn"],
  ["99.000đ", "chưa tới một trăm ngàn"],
  ["100.000", "tầm một trăm ngàn"],
  ["₫189.000", "chưa tới hai trăm ngàn"],
  ["₫1.057.000", "chưa tới một triệu một trăm ngàn"],
  ["₫1", ""], ["35000–59000", ""], ["₫0", ""], ["", ""],
]) assert.equal(pricePhrase(shown), expected);
for (let n = 1000; n <= 7000000; n += 527) {
  const phrase = pricePhrase(n);
  if (!phrase) continue;
  const value = spokenPriceAmounts(phrase)[0];
  assert.ok(value >= n && value <= n * 1.06, `${n} -> ${phrase} -> ${value}`);
  assert.equal(phrase.startsWith("chưa tới"), value > n);
}
const item = { title: "Nồi", priceDisplay: "₫189.000" };
const soft = resolvePriceMode(item, "soft_price", { usePagePrice: true });
assert.equal(soft.phrase, "chưa tới hai trăm ngàn");
assert.equal(resolvePriceMode({ ...item, skus: [{ price: "₫230.000", priceSource: "sku" }] }, "soft_price", { usePagePrice: true }).phrase, "chưa tới hai trăm ngàn");
// Multi-SKU page soft: allow page ceiling even when variants disagree (exact/auto still blocked).
const multiSoft = resolvePriceMode({
  title: "Redchef",
  priceDisplay: "₫207.190",
  skus: [
    { name: "20cm", price: "₫180.000", priceSource: "sku" },
    { name: "24cm", price: "₫207.190", priceSource: "sku" },
    { name: "28cm", price: "₫250.000", priceSource: "sku" },
  ],
}, "soft_price", { usePagePrice: true, confirmedSkuPrice: "₫207.190" });
assert.equal(multiSoft.speak, "soft");
assert.match(multiSoft.phrase, /chưa tới hai trăm mười ngàn/);
const tiered = resolvePriceMode({
  title: "Hộp Haru",
  priceDisplay: "₫92.600",
  skus: [
    { name: "Nhỏ", price: "₫89.000", priceSource: "sku" },
    { name: "Lớn", price: "₫120.000", priceSource: "sku" },
  ],
}, "soft_price", { usePagePrice: true });
assert.equal(tiered.speak, "soft");
assert.match(tiered.phrase, /chưa tới chín mươi lăm ngàn/);
assert.equal(resolvePriceMode({
  title: "Hộp Haru", priceDisplay: "₫92.600",
  skus: [
    { name: "Nhỏ", price: "₫89.000", priceSource: "sku" },
    { name: "Lớn", price: "₫120.000", priceSource: "sku" },
  ],
}, "exact_price", { usePagePrice: true }).speak, "exact");
assert.match(resolvePriceMode({ ...item, skus: [{ name: "A" }, { name: "B" }] }, "soft_price", { usePagePrice: true }).phrase, /chưa tới hai trăm ngàn/);
assert.equal(resolvePriceMode({ ...item, skus: [{ name: "A" }, { name: "B" }] }, "exact_price", { usePagePrice: true }).shown, "₫189.000");
const testPrice = { scenes: [{ dialogue: "Chỉ với ₫189.000 là có nồi bốn lít." }] };
applyVoicePrice(testPrice, soft);
assert.equal(testPrice.voiceScript, "Chưa tới hai trăm ngàn là có nồi bốn lít.");
applyVoicePrice(testPrice, soft);
assert.equal(testPrice.hook, testPrice.voiceScript);
assert.equal(testPrice.voiceScript, "Chưa tới hai trăm ngàn là có nồi bốn lít.");
testPrice.scenes[0].dialogue = "Một trăm tám mươi chín ngàn cho nồi bốn lít.";
applyVoicePrice(testPrice, soft);
assert.equal(testPrice.voiceScript, "Chưa tới hai trăm ngàn cho nồi bốn lít.");
const boundary = { scenes: [{ dialogue: "Chưa tới một trăm ngàn cho cả bộ." }] };
applyVoicePrice(boundary, resolvePriceMode({ priceDisplay: "₫100.000" }, "soft_price", { usePagePrice: true }));
assert.equal(boundary.voiceScript, "Tầm một trăm ngàn cho cả bộ.");
const selling = buildNarrationRequest({ product: item, settings: { priceMode: "soft_price", usePagePrice: true } });
const packet = JSON.parse(selling.input[1].content[0].text);
assert.equal(packet.price.spokenPhrase, soft.phrase);
assert.equal(packet.hookShape, undefined);
assert.ok(buildGptWebPrompt({ product: item, priceMode: "soft_price", skuPrice: item.priceDisplay }).includes(soft.phrase));
const lines = [
  "Nấu lẩu bên dưới, hấp tôm ngay bên trên.",
  "Cái nồi lẩu điện bốn lít này có sẵn xửng hấp đi kèm luôn.",
  "Tôm với rau để riêng trên xửng, khỏi thả hết vô nước lẩu. Trên bàn cũng đỡ phải kê thêm một cái nồi nữa.",
  "Ưng kiểu hai tầng thì xem trong giỏ nha.",
];
assert.deepEqual(voiceFeedback(lines.join(" "), 15).notes, []);
const scenes = lines.map((dialogue, i) => ({ start: [0, 3, 6, 12][i], end: [3, 6, 12, 15][i], dialogue, spoken: "voiceover" }));
const product = { title: "Nồi lẩu điện 4L kèm xửng hấp" };
const result = parsePack(JSON.stringify({ scenes, hook: "Hook cũ", productName: product.title, duration: 15, format: "pov" }));
assert.equal(result.pack.hook, lines[0]);
assert.deepEqual(splitVoice(lines.join("\n"), scenes), lines);
assert.equal(splitVoice(lines.join(" "), scenes).join(" "), lines.join(" "));
assert.deepEqual(splitVoice("Một câu.", scenes), ["Một", "câu.", "", ""]);
assert.equal(countSpeech("Nồi bốn lít"), 3);
assert.equal(parsePack(JSON.stringify({ productName: "Test", scenes: [] })).ok, false);
const prompt = renderMasterPrompt(result.pack);
assert.deepEqual(readTimelineSpeech(prompt), lines);
assert.equal(replaceTimelineSpeech("Manual", lines), null);
assert.match(prompt, /12–15 seconds — Call to action/);
const edited = lines.map((text) => text.replace("rau", "cá"));
assert.deepEqual(readTimelineSpeech(replaceTimelineSpeech(prompt, edited)), edited);
const bad = voiceFeedback("Chào cả nhà. Món này siêu xịn. Nhanh tay mua ngay kẻo hết.", 15);
assert.ok(bad.notes.some((n) => n.includes("Mở thẳng")));
assert.ok(bad.notes.some((n) => n.includes("lời khen")));
assert.ok(bad.notes.some((n) => n.includes("thúc ép")));
assert.equal(voiceFeedback("Nồi này có xửng hấp. Xem nồi trong giỏ nha.", 15).notes.length, 1);
for (const duration of [15, 30]) {
  const web = buildGptWebPrompt({ duration, product });
  const custom = apiSystemPrompt(DEFAULT_GPT_WEB_SYSTEM, duration, true);
  const body = buildNarrationRequest({ settings: { duration, format: "hybrid" }, product, systemPrompt: custom, character: { images: ["face"] } });
  const context = JSON.parse(body.input[1].content[0].text);
  const writerRules = body.input[0].content;
  assert.equal(context.durationRequested, duration);
  assert.equal(context.sellerBrief, undefined);
  assert.match(writerRules, /TikTok Shop Affiliate Creator Việt Nam/);
  assert.match(writerRules, /một bản thoại|scripts\.direct/);
  assert.doesNotMatch(writerRules, /scripts\.conversation/);
  assert.match(writerRules, /spokenPhrase|mở bằng đúng cụm giá/);
  assert.doesNotMatch(writerRules, /1\. Chưa tới năm chục|Ngại\/Ngán|Mặc định không cần xưng hô/);
  assert.match(web, /Master Prompt V7/);
  assert.ok(web.includes(`${duration}-second`));
  assert.ok(!web.includes(`${duration === 15 ? 30 : 15}-second`));
  assert.ok(!writerRules.includes("Không tạo mặt người"));
}
const listing = {
  title: "[HÀNG MỚI] Nồi lẩu inox nắp kính size 26cm. \uFFFCNồi lẩu inox dày dặn chắc chắn, đa năng tiện dụng",
  priceDisplay: "₫7.999", sold: "5.4K đã được bán", rating: "3.8", skus: [{ name: "Nồi Lẩu 26cm" }],
};
const request = buildNarrationRequest({
  product: listing, settings: { format: "hybrid", duration: 15, priceMode: "soft_price", usePagePrice: true },
});
const { product: salesBrief, price: priceBrief } = JSON.parse(request.input[1].content[0].text);
assert.equal(salesBrief.name, "Nồi lẩu inox nắp kính size 26cm");
assert.equal(salesBrief.salesLine, "hơn năm ngàn lượt bán");
assert.equal(priceBrief.spokenPhrase, "chưa tới tám ngàn");
assert.deepEqual(salesBrief.voiceLines, ["inox", "nắp kính", "26cm"]);
assert.equal(soldPhrase("1.218 đã được bán"), "hơn một ngàn lượt bán");
assert.equal(soldPhrase("5K đã bán"), "khoảng năm ngàn lượt bán");
assert.equal(soldPhrase("5,4K đã bán"), salesBrief.salesLine);
assert.equal(soldPhrase("3.8"), "");
assert.equal(soldPhrase("167 đánh giá"), "");
assert.equal(soldPhrase(""), "");
assert.deepEqual(spokenPriceAmounts("Chưa tới tám ngàn. Hơn năm ngàn lượt bán rồi."), [8000]);
const strong = [
  "Chưa tới tám ngàn là giá cái nắp hay nguyên nồi vậy?",
  "Nguyên cái nồi lẩu inox hai mươi sáu phân luôn á!",
  "Có cả nắp kính, nhìn vô là biết nước lẩu sôi chưa, khỏi mở nắp hoài.",
  "Mẫu này hơn năm ngàn lượt bán rồi.",
  "Vô giỏ coi còn giá đó không nha!",
];
const sample = parsePack(JSON.stringify({
  productName: "Nồi lẩu inox", format: "hybrid", durationSec: 15,
  scripts: {
    direct: strong,
    conversation: ["Chỉ ba ngàn đồng.", "Nồi này đẹp.", "Gắp đồ ở mép.", "Thật tiện.", "Mua ngay!"],
  },
  scenes: [0,3,6,10.5,13].map((start,i) => ({ start, end: [3,6,10.5,13,15][i], visual: "Pot." })),
})).pack;
const deal = resolvePriceMode(listing, "soft_price", { usePagePrice: true });
sample.usePagePrice = true;
sample.priceModeRequested = "soft_price";
selectVoice(sample, deal, listing);
assert.equal(sample.voiceChoice, "direct");
assert.equal(sample.voiceOptions.conversation, undefined);
assert.deepEqual(readTimelineSpeech(renderMasterPrompt(sample)), strong);

// Prefer differentiator over a soft-price sentence that eats half the script.
const redchef = {
  title: "Redchef Chảo chống dính bằng gốm đá không chứa PFAS PTFE & PFOA phù hợp với mọi loại bếp",
  priceDisplay: "₫207.190",
  skus: [
    { name: "20cm", price: "₫180.000", priceSource: "sku" },
    { name: "24cm", price: "₫207.190", priceSource: "sku" },
  ],
};
const redDeal = resolvePriceMode(redchef, "soft_price", { usePagePrice: true, confirmedSkuPrice: "₫207.190" });
const redPack = parsePack(JSON.stringify({
  productName: "Redchef", format: "hybrid", durationSec: 15, hookStrategy: "auto",
  scripts: {
    direct: [
      "Chảo Redchef này phủ gốm đá chống dính, không chứa PFAS, PTFE hay PFOA nha.",
      "Chiên xong lau khăn ẩm là được, nhà bếp từ cũng xài được.",
      "Chưa tới hai trăm mười ngàn cho cái chảo gốm đá.",
      "Xem chảo Redchef trong giỏ nha.",
    ],
    conversation: [
      "Chảo Redchef này xài được cả bếp ga lẫn bếp từ hả?",
      "Được nha, chưa tới hai trăm mười ngàn là mình có một cái chảo chống dính phủ gốm đá dùng được trên mọi loại bếp.",
      "Chảo còn được nhà cung cấp bảo hành một năm nữa.",
      "Coi chảo Redchef trong giỏ nha.",
    ],
  },
  scenes: [0, 3.5, 8, 12].map((start, i) => ({ start, end: [3.5, 8, 12, 15][i], visual: "Pan." })),
})).pack;
selectVoice(redPack, redDeal, redchef);
assert.equal(redPack.voiceChoice, "direct");
assert.ok(redPack.voiceScript.includes("PFAS") || redPack.voiceScript.includes("gốm đá"));
assert.ok(countSpeech(redPack.scenes.find((scene) => /chưa tới hai trăm mười ngàn/i.test(scene.dialogue))?.dialogue || "") <= 14);
assert.ok(!reviewPack(sample, listing, []).some((row) => row.item === "Giá" && row.status === "fail"));
const countCase = { scenes: [{ dialogue: "Hơn tám ngàn lượt bán. Chưa tới tám ngàn đồng." }] };
applyVoicePrice(countCase, deal);
assert.ok(countCase.voiceScript.startsWith("Hơn tám ngàn lượt bán."));
const longCustom = `### CREATIVE DIRECTION
Keep southern delivery.
Target dialogue density:

- 15 seconds: 55–70
- 30 seconds: 110–130

### OUTPUT FORMAT

Return only one complete Master Prompt V5.
Use exactly eight sections:
### 1. PRODUCT IDENTITY LOCK
Keep glass lid.
If the requested duration exceeds the single-generation limit, generate connected clips.`;
const filtered = apiSystemPrompt(longCustom, 15, true);
assert.match(filtered, /Keep southern delivery/);
assert.match(filtered, /Keep glass lid/);
assert.doesNotMatch(filtered, /Target dialogue density|30 seconds:|connected clips|Return only one complete Master Prompt/);
console.log("Sales narration, CTA, duration, SKU, sold counts, variant selection and custom prompt checks passed");
