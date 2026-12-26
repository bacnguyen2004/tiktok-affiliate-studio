import assert from "node:assert/strict";
import {
  assembleLocalPack, buildNarrationRequest, buildNarrationExpandRequest, prepareNarration,
  renderMasterPrompt, resolvePriceMode,
} from "../src/core/content-engine.js";
import { VOICE_BRIEF, countSpeech, narrationRisk, readTimelineSpeech } from "../src/core/sales-voice.js";
import { buildGrokChatText } from "../src/core/grok-chat.js";
import { buildGptProjectPayload, buildGptWebPrompt, projectPriceSpeak } from "../src/core/gpt-web.js";
import { universalSections } from "../src/core/universal.js";

const product = {
  title: "Tranh đồng hồ tráng gương treo tường",
  categoryName: "Trang trí nhà cửa",
  descriptionRaw: "Mặt tranh bằng mica tráng gương. Viền composite. Tranh trang trí kết hợp đồng hồ.",
  priceDisplay: "₫138.180",
  skus: [
    { name: "GBF 6563 / 30x60cm", price: "₫138.180", priceSource: "sku" },
    { name: "Mẫu khác", price: "₫138.180", priceSource: "page_fallback" },
  ],
};
const settings = { duration: 15, priceMode: "soft_price", skuIndex: 0, hook: "auto" };
const context = { product, settings };
const packet = request => JSON.parse(request.input[1].content[0].text);
const price = "chưa tới một trăm bốn mươi ngàn";
for (const duration of [15, 30]) {
  for (const build of [buildNarrationRequest, buildNarrationExpandRequest]) {
    const request = build({ product, settings: { ...settings, duration } });
    assert.ok(request.input[0].content.includes(VOICE_BRIEF));
    assert.equal(packet(request).priceHookRequired, true); // auto + verified price => price hook
    assert.equal(packet(request).price.spokenPhrase, price);
    assert.equal(packet(request).target.min, duration === 15 ? 58 : undefined);
    assert.equal(packet(request).target.max, duration === 15 ? 66 : undefined);
    if (duration === 30) {
      assert.equal(packet(request).target.flexible, true);
      assert.equal(packet(request).target.mustReachMin, false);
    }
    assert.equal(request.max_output_tokens, 12000);
    assert.equal(request.text.format.schema.properties.visualIdeas, undefined);
    if (duration === 30) assert.equal(request.reasoning.effort, "low");
  }
}
for (const priceMode of ["soft_price", "exact_price"]) {
  const hook = packet(buildNarrationRequest({ product, settings: { ...settings, priceMode, hook: "price" } }));
  assert.equal(hook.priceHookRequired, true);
  assert.equal(hook.price.spokenPhrase || hook.price.shown, priceMode === "soft_price" ? price : product.priceDisplay);
}
const unverified = packet(buildNarrationRequest({ product, settings: { ...settings, hook: "price", skuIndex: 1 } }));
assert.equal(unverified.price.speak, "none");
assert.equal(unverified.priceHookRequired, false);
assert.equal(resolvePriceMode({ ...product, priceDisplay: "₫1" }, "soft_price", { usePagePrice: true }).speak, "none");
assert.equal(projectPriceSpeak({ priceMode: "soft_price", skuPrice: product.priceDisplay, pricePhrase: "" }), "Không nói giá.");
for (const web of [buildGptWebPrompt, buildGptProjectPayload]) {
  const prompt = web({ product, duration: 15, priceMode: "soft_price", pricePhrase: "" });
  assert.ok(prompt.includes(VOICE_BRIEF));
  assert.ok(!prompt.includes("scripts.direct"));
  assert.match(prompt, /Không nói giá/);
}

const catalog = "Tranh đồng hồ này chưa tới một trăm bốn mươi ngàn nha. Mẫu này cỡ ba mươi nhân sáu mươi xen ti mét. Mặt tranh là mica tráng gương, in nét, viền composite. Treo lên vừa có tranh làm điểm nhấn, vừa tiện coi giờ. Mọi người ngó mẫu trong giỏ nha.";
const natural = "Góc tường này treo tranh hay treo đồng hồ ta? Mẫu này có cả hai luôn nè. Ngồi ở sofa, liếc lên là coi được giờ. Mặt tranh bằng mica tráng gương. Cỡ này chưa tới một trăm bốn mươi ngàn. Đo thử chỗ treo rồi chọn cỡ trong giỏ nha.";
const unsafe = "Tui đã xài mẫu này rồi. Mọi người xem trong giỏ nha.";
const raw = scripts => JSON.stringify({ buyerNeed: "Trang trí góc phòng", sellingPoint: "Tranh có đồng hồ", scripts });
assert.ok(countSpeech(natural) >= 50 && countSpeech(natural) <= 65);
for (const key of ["direct", "benefit", "conversation"]) {
  const scripts = { direct: catalog, benefit: catalog, conversation: catalog, [key]: natural };
  // Price hook restored: the catalog take opens with the price, the natural take says it later.
  assert.notEqual(prepareNarration(raw(scripts), context).voiceChoice, key);
  assert.match(prepareNarration(raw(scripts), context).voiceScript, /^Tranh đồng hồ này chưa tới/);
}
const response = raw({ direct: catalog, conversation: natural, benefit: unsafe });
const chosen = prepareNarration(response, context);
assert.equal(chosen.voiceOptions.benefit, undefined);
assert.throws(() => prepareNarration(response, context, "benefit"), /đã mua hoặc dùng/);
assert.throws(() => prepareNarration(raw({ direct: unsafe }), context), /đã mua hoặc dùng/);
assert.equal(prepareNarration(response, { product, settings: { ...settings, hook: "price" } }).voiceScript, catalog);
const pack = assembleLocalPack(chosen, context);
const final = buildGrokChatText({ masterPrompt: renderMasterPrompt(pack) });
assert.equal(universalSections(final).length, 9);
// Price hook restored: with auto opening, the take that opens with the price is chosen.
assert.equal(readTimelineSpeech(final).join(" "), catalog);
assert.doesNotMatch(final, /scripts\.direct|alternateOpenings|ba góc khác nhau|Tui đã xài|treo đồng hồ ta/);
for (const risky of ["Cam kết hiệu quả 100%", "Chữa khỏi đau lưng", "Chỉ hôm nay", "Nhắn qua Zalo", "Mình đã\ndùng rồi"]) {
  assert.ok(narrationRisk(risky.normalize("NFD")), risky);
}
assert.equal(narrationRisk("Chất liệu 100% cotton. Mình chọn cỡ trong giỏ nha."), "");
console.log("Natural voice, price, risk checks and V7 output OK", countSpeech(natural), "syllables");
