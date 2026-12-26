import assert from "node:assert/strict";
import {
  buildNarrationRequest, buildNarrationExpandRequest, prepareNarration, assembleLocalPack, renderMasterPrompt,
} from "../src/core/content-engine.js";
import { openingFeedback, voiceFeedback, readTimelineSpeech } from "../src/core/sales-voice.js";
import { buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { webInstructions } from "../src/core/universal.js";
import { pickPriceLine } from "../src/core/voice-price.js";

const product = {
  title: "Ấm siêu tốc GD-ST20 2.5L",
  descriptionRaw: "Đế điện rời, dung tích 2.5L, công suất 1500W, có đèn báo khi đun.",
  priceDisplay: "₫119.000",
};
const settings = { duration: 30, priceMode: "soft_price", usePagePrice: true, hook: "auto", format: "hybrid" };
const context = { product, settings, character: { images: ["face"] } };
const packet = req => JSON.parse(req.input[1].content[0].text);
const oldRules = /như đang bực hộ|chạm đúng điều khách ngán|nhấn vào chữ gây tiếc|vào thẳng chuyện tốn tiền|a frustrating expense or hassle|điều tốn tiền hoặc phiền phức/iu;
for (const duration of [15, 30]) {
  for (const build of [buildNarrationRequest, buildNarrationExpandRequest]) {
    const req = build({ ...context, settings: { ...settings, duration } });
    assert.doesNotMatch(JSON.stringify(req.input), oldRules);
    assert.match(req.input[0].content, /Tự chọn thứ tự kể/);
    assert.doesNotMatch(req.input[0].content, /cân nhắc năm hướng|bốn nhịp/);
    assert.equal(packet(req).openingMode, "auto");
    // Price hook restored: auto + verified price opens with the price in sentence 1.
    assert.equal(packet(req).priceHookRequired, true);
    assert.match(packet(req).price.rule, /HOOK GIÁ|Câu đầu chứa đúng/);
    assert.doesNotMatch(packet(req).price.rule, /cuối phần giữa hoặc trước câu mời giỏ/);
    assert.ok(req.text.format.schema.properties.sceneGoals);
  }
  const oldWeb = webInstructions(duration).replace(
    "as a seller speaking directly to one customer. Let the product guide the order of ideas.",
    "in four beats: a frustrating expense or hassle, the product and its real convenience, a specific use, then the result.",
  );
  for (const build of [buildGptWebPrompt, buildGptProjectPayload]) {
    const text = build({ product, duration, systemPrompt: oldWeb + "\nGiữ ánh sáng ban mai.", voiceStyle: "Xưng anh chị." });
    assert.doesNotMatch(text, oldRules);
    assert.match(text, /Giữ ánh sáng ban mai/);
    assert.match(text, /Xưng anh chị/);
    assert.equal(text.split("Under VIDEO OBJECTIVE").length, 2);
  }
}
for (const hook of ["question", "benefit", "price"]) {
  const data = packet(buildNarrationRequest({ ...context, settings: { ...settings, hook } }));
  assert.equal(data.openingMode, hook);
  assert.equal(data.priceHookRequired, hook === "price");
  if (hook === "price") assert.equal(data.price.spokenPhrase, data.variety.priceLine);
  else assert.match(data.price.rule, /Giữ cách mở đã chọn/);
}
const silent = packet(buildNarrationRequest({ ...context, settings: { ...settings, hook: "price", priceMode: "no_price" } }));
assert.match(silent.opening, /Không nhắc giá/);
assert.equal(silent.variety.priceLine, undefined);
assert.equal(pickPriceLine("₫120.000", () => 0), "tầm một trăm hai mươi ngàn");

const complaint = "Tới lúc rót nước còn phải né cái dây điện, bực thiệt đó các bác!";
const alternate = "Nhà đông người, các bác xem thử cái ấm hai lít rưỡi này nè!";
const lines = [
  complaint,
  "Ấm siêu tốc GD-ST20 cỡ một trăm hai mươi ngàn có đế điện rời, nhấc ấm lên rót là dây nằm lại dưới đế.",
  "Dung tích hai lít rưỡi tiện đun một lượt cho cả nhà pha trà, pha cà phê buổi sáng.",
  "Công suất một ngàn năm trăm oát giúp nước mau sôi, có đèn báo để biết ấm đang đun.",
  "Có nước nóng cho cả nhà mà tới lúc rót thì chỉ cần cầm mỗi cái ấm.",
  "Các bác ghé giỏ lấy ấm này nha.",
];
const raw = JSON.stringify({
  buyerNeed: "Đun nước cho cả nhà", sellingPoint: "Dung tích hai lít rưỡi",
  scripts: { direct: lines.join(" ") }, alternateOpenings: { direct: alternate },
  sceneGoals: [
    { phrase: "tới lúc rót nước", spoken: "dialogue", visual: "The complete kettle rests on the counter." },
    { phrase: "đế điện rời", spoken: "voiceover", visual: "The kettle and its separate base are clearly visible." },
    { phrase: "dung tích hai lít", spoken: "dialogue", visual: "The entire kettle is visible beside breakfast cups." },
    { phrase: "có đèn báo để biết", spoken: "dialogue", visual: "The kettle remains on its base with the indicator unchanged." },
    { phrase: "chỉ cần cầm mỗi", spoken: "voiceover", visual: "The cord stays with the base." },
    { phrase: "các bác ghé giỏ", spoken: "dialogue", visual: "The complete selected kettle remains in view." },
  ],
});
assert.match(voiceFeedback(lines.join(" "), 30).notes.join(" "), /mã mẫu và giá/);
assert.match(openingFeedback(complaint).notes.join(" "), /cảm thán/);
assert.deepEqual(openingFeedback("Chưa tới hai trăm ngàn mà có chảo chống dính rồi nè!").notes, []);
const best = prepareNarration(raw, context);
// Price hook restored: an alternate opening without the price no longer replaces the first sentence.
assert.equal(best.hook, complaint);
// (A priced alternate is not swapped in here because this fixture already says the price in sentence 2,
// and the swap rule never lets the price appear twice.)
const locked = prepareNarration(raw, context, "direct");
assert.equal(locked.voiceScript, lines.join(" "));
const pack = assembleLocalPack(locked, context);
assert.deepEqual(readTimelineSpeech(renderMasterPrompt(pack)), lines);
assert.match(pack.scenes[1].visual, /separate base/);
assert.deepEqual(pack.scenes.map(scene => scene.spoken), ["dialogue", "voiceover", "dialogue", "dialogue", "voiceover", "dialogue"]);
assert.match(pack.scenes[3].visual, /indicator unchanged/);
assert.equal(pack.scenes[3].spoken, "dialogue");
console.log("Adaptive openings, kettle, manual locks, price selection and Web migration passed.");
