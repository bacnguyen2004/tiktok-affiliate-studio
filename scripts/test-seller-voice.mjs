import assert from "node:assert/strict";
import { assembleLocalPack, buildNarrationRequest, prepareNarration, renderMasterPrompt, voiceStyleExamples } from "../src/core/content-engine.js";
import { voiceFeedback, readTimelineSpeech } from "../src/core/sales-voice.js";
import { buildChatGptBundle } from "../src/core/chatgpt-manual.js";
import { apiSystemPrompt, buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { webRequest } from "../src/core/web-flow.js";
import { webInstructions } from "../src/core/universal.js";

const product = { title: "Ấm siêu tốc GD-ST20", priceDisplay: "₫115.000", descriptionRaw: "Dung tích 2.5L. Công suất 1500W. Đế điện rời." };
const voiceSamples = "Coi cái khóa nè.\r\nDạ, chỉ 79k thôi.\r\n\r\nĐây, chưa tới tám mươi ngàn đó.\n\nCoi cái khóa nè. Dạ, chỉ 79k thôi.";
const examples = ["Coi cái khóa nè. Dạ, chỉ [giá] thôi.", "Đây, [giá] đó."];
const settings = { duration: 30, voiceSamples, voiceStyle: "Gọi anh chị.", priceMode: "soft_price", usePagePrice: true };
const packet = request => JSON.parse(request.input[1].content[0].text);
assert.deepEqual(voiceStyleExamples(voiceSamples), examples);
assert.deepEqual(voiceStyleExamples("₫89.990, 120 000đ, 99k, năm chục ngàn."), ["[giá], [giá], [giá], [giá]."]);
assert.ok(voiceStyleExamples("  ").length > 1);
assert.equal(voiceStyleExamples("a".repeat(2100))[0].length, 1800);
for (const duration of [15, 30]) {
  const config = { ...settings, duration };
  const req = buildNarrationRequest({ product, settings: config });
  const data = packet(req);
  assert.equal(Object.keys(req.text.format.schema.properties)[0], "scripts");
  assert.deepEqual(data.styleExamples, examples);
  assert.equal(data.style, config.voiceStyle);
  assert.equal(data.price.spokenPhrase, "chưa tới một trăm hai mươi ngàn");
  assert.doesNotMatch(JSON.stringify(data.product), /khóa nè|79k/);
  assert.doesNotMatch(JSON.stringify(req.input), /bốn nhịp|cân nhắc năm hướng|tám mươi ngàn|79k/);
  const old = webInstructions(duration).replace("as a seller speaking directly to one customer. Let the product guide the order of ideas.",
    "in four beats: a product-specific hook, supporting evidence, a practical benefit, then the result.");
  const systemPrompt = old + "\nGiữ nền xanh.";
  assert.equal(apiSystemPrompt(systemPrompt, duration), "Giữ nền xanh.");
  const opts = { ...config, product, systemPrompt };
  for (const text of [buildGptProjectPayload(opts), buildGptWebPrompt(opts), buildChatGptBundle({ product }, null, config),
    ...["", "https://chatgpt.com/g/demo"].map(projectUrl => webRequest({ duration, projectUrl, product, marker: "test", settings: config }))]) {
    assert.ok(text.includes(JSON.stringify({ styleExamples: examples })));
    assert.match(text, /Gọi anh chị/);
    assert.doesNotMatch(text, /four beats|bốn nhịp|tám mươi ngàn|79k/);
  }
  const cleared = webRequest({ product, duration, settings, panel: { voiceSamples: "" } });
  assert.doesNotMatch(cleared, /khóa nè/);
  const priced = packet(buildNarrationRequest({ product, settings: { ...config, hook: "price" } }));
  assert.equal(priced.priceHookRequired, true);
  assert.doesNotMatch(priced.opening, /Ví dụ|tự ngắt|kết quả/);
}

const stiff = "Hai lít rưỡi là dung tích đáng để ý. Đun một lượt cho cả nhà, khỏi phải đun riêng từng ly.";
const notes = voiceFeedback(stiff, 30).notes.join(" ");
assert.match(notes, /đáng để ý/);
assert.match(notes, /làm riêng từng/);
assert.deepEqual(voiceFeedback("Cái ấm này hai lít rưỡi đó các bác. Đế điện rời nha. Mẫu này em để trong giỏ cho các bác rồi đó.", 30).notes, []);

const ctx = { product: { title: "Khay gỗ chia ngăn" }, settings: { ...settings, priceMode: "no_price" } };
const raw = (first, other) => JSON.stringify({
  buyerNeed: "Bày bánh", sellingPoint: "Chia ngăn",
  scripts: { direct: first + " Mứt một bên, hạt một bên. Các bác xem khay trong giỏ nha." },
  alternateOpenings: { direct: other },
});
const base = "Cái khay gỗ này chia ngăn sẵn rồi.";
const keyword = "Cái khay gỗ này chia ngăn sẵn, tiện lắm.";
const draft = prepareNarration(raw(base, keyword), ctx);
assert.equal(draft.hook, base);
assert.equal(prepareNarration(raw(keyword, base), ctx).hook, keyword);
const prompt = renderMasterPrompt(assembleLocalPack(draft, ctx));
assert.equal(readTimelineSpeech(prompt).join(" "), draft.voiceScript);
assert.doesNotMatch(prompt, /styleExamples|khóa nè|79k|tiện lắm/);
console.log("Seller voice, custom examples, price isolation, Web migration and approved speech passed.");
