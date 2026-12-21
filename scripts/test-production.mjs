import assert from "node:assert/strict";
import {
  buildNarrationRequest, prepareNarration, buildDirectorRequest, assembleDirection, renderMasterPrompt,
} from "../src/core/content-engine.js";
import { apiSystemPrompt } from "../src/core/gpt-web.js";
import { readTimelineSpeech, voiceFeedback } from "../src/core/sales-voice.js";

const product = {
  title: "[HÀNG MỚI] Nồi lẩu inox nắp kính size 26cm. Nồi lẩu inox dày dặn chắc chắn, đa năng tiện dụng",
  priceDisplay: "₫7.999", sold: "5.4K đã được bán", rating: "3.8", skus: [{ name: "Nồi Lẩu 26cm" }],
};
const direct = [
  "Chưa tới tám ngàn cho nồi lẩu inox hai mươi sáu phân.",
  "Có nắp kính đi cùng, ngày thường đem nấu canh cũng tiện chứ bộ.",
  "Đâu cần đợi tới bữa lẩu mới xài. Tính chung, sản phẩm này có hơn năm ngàn lượt bán rồi.",
  "Coi nồi lẩu này trong giỏ nha.",
];
const conversation = [
  "Chưa tới tám ngàn là cái nắp hay cả nồi vậy?",
  "Nguyên cái nồi lẩu inox hai mươi sáu phân, có cả nắp kính luôn.",
  "Cái hay là đang ngồi ăn, liếc qua là biết nước lẩu sôi lại chưa, khỏi nhấc nắp lên coi hoài.",
  "Vô giỏ coi giá nồi này nha!",
];
const notes = voiceFeedback(direct.join(" "), 15).notes;
assert.ok(notes.some((note) => note.includes("báo cáo")));
assert.ok(notes.some((note) => note.includes("gượng")));
const raw = (scripts) => JSON.stringify({
  buyerNeed: "Giá cho nồi hay nắp?", sellingPoint: "Nồi kèm nắp kính", scripts,
});
const settings = { duration: 15, priceMode: "soft_price", usePagePrice: true, voiceStyle: "Hỏi rồi đáp liền." };
const context = {
  product, settings, images: [{ dataUrl: "data:image/jpeg;base64,PRODUCT" }],
  character: { images: ["data:image/jpeg;base64,PERSON"] },
  systemPrompt: apiSystemPrompt("### CREATIVE DIRECTION\nCAMERA_TEST\n### VIETNAMESE DIALOGUE AND NARRATION\nREWRITE_TEST\n### PRODUCT ACCURACY AND CONTENT SAFETY\nSAFETY_TEST", 15, true),
};
const roundTwo = [
  "Chưa tới tám ngàn là được nguyên nồi lẩu, có nắp luôn nha.",
  "Nồi này bằng inox, cỡ hai mươi sáu phân.",
  "Cái nắp bằng kính nên lúc nấu, mình nhìn được nước lẩu bên trong, muốn coi nước sôi chưa cũng khỏi nhấc nắp lên.",
  "Mở giỏ xem mẫu nồi inox nha.",
];
assert.ok(voiceFeedback(roundTwo.join(" "), 15).notes.some((note) => note.includes("24/53")));
const question = { ...context, settings: { ...settings, hook: "question" } };
assert.equal(prepareNarration(raw({ direct: roundTwo, conversation }), question).voiceChoice, "conversation");
const getOpening = (settings) => JSON.parse(buildNarrationRequest({ product, settings }).input[1].content[0].text).opening;
assert.match(getOpening(question.settings), /câu hỏi/);
assert.match(getOpening({ ...settings, hook: "price" }), /cụm giá|giá được phép/);
assert.match(getOpening({ ...settings, hook: "benefit" }), /lợi ích/);
assert.equal(getOpening({ ...settings, hook: "price", priceMode: "no_price" }), getOpening({ ...settings, priceMode: "no_price" }));
const writer = buildNarrationRequest(context);
const packet = JSON.parse(writer.input[1].content[0].text);
assert.equal(writer.input[1].content.length, 1);
assert.equal(writer.text.format.name, "affiliate_narration");
assert.equal(packet.style, settings.voiceStyle);
assert.equal(packet.price.spokenPhrase, "chưa tới tám ngàn");
assert.equal(packet.rhythmExamplesOnly, undefined);
assert.match(writer.input[0].content, /spokenPhrase|mở bằng đúng cụm giá|phiên bản sáng tạo độc lập/i);
assert.doesNotMatch(writer.input[0].content, /khăn bếp.*đôi giày.*đèn/si);
assert.ok(packet.skuLock);
assert.doesNotMatch(JSON.stringify(writer), /data:image|REWRITE_TEST|7\.999/);
assert.match(packet.directionContext.preferences, /CAMERA_TEST/);
assert.doesNotMatch(JSON.stringify(packet), /sellerBrief|rhythmExamplesOnly|captionRule|productFocus|selectedImageCount|photoCount/);
const narration = prepareNarration(raw({ direct, conversation }), context);
assert.equal(narration.voiceChoice, "conversation");
assert.equal(narration.voiceScript, conversation.join(" "));
assert.deepEqual(narration.voiceOptions.direct, direct);
assert.equal(narration.scenes[0].start, 0);
assert.equal(narration.scenes.at(-1).end, narration.duration);
assert.ok(narration.scenes.every((s, i, all) => s.end > s.start && (!i || s.start === all[i-1].end)));
const body = buildDirectorRequest(context, narration);
assert.equal(body.text.format.name, "affiliate_direction");
assert.equal(body.input[1].content.length, 3);
assert.match(body.input[0].content, /CAMERA_TEST.*SAFETY_TEST/s);
assert.doesNotMatch(JSON.stringify(body), /REWRITE_TEST|Tính chung|chứ bộ|rhythmExamplesOnly|Hỏi rồi đáp liền/);
const { lockedLines } = JSON.parse(body.input[1].content[0].text);
assert.deepEqual(lockedLines.map((line) => line.dialogue), conversation);
assert.deepEqual(body.text.format.schema.properties.shots.required, lockedLines.map((line) => line.id));
const direction = {
  productName: "Nồi lẩu inox", format: "pov", productIdentityLock: "Steel pot with glass lid.",
  shots: Object.fromEntries(lockedLines.toReversed().map(({ id }) =>
    [id, { visual: "Pot " + id, spoken: "dialogue", dialogue: "overwritten", start: 999 }])),
  durationSec: 99, voiceScript: "overwritten", hook: "overwritten", scenes: [],
};
const pack = assembleDirection(JSON.stringify(direction), narration);
assert.equal(pack.scenes[0].visual, "Pot shot_1");
assert.equal(pack.scenes[0].spoken, "voiceover");
assert.equal(pack.scenes[0].start, 0);
assert.equal(pack.durationSec, narration.duration);
assert.equal(pack.voiceScript, narration.voiceScript);
assert.equal(pack.hook, conversation[0]);
assert.deepEqual(readTimelineSpeech(renderMasterPrompt(pack, { priceSpeak: "soft" })), conversation);
assert.throws(() => assembleDirection("{}", narration));
direction.shots.shot_2.visual += '\nVietnamese dialogue: "extra"';
assert.throws(() => assembleDirection(JSON.stringify(direction), narration), /lẫn trong/);
delete direction.shots.shot_2;
assert.throws(() => assembleDirection(JSON.stringify(direction), narration));
assert.throws(() => prepareNarration("bad JSON", context));
assert.throws(() => prepareNarration(raw({ direct: [""] }), context));
assert.throws(() => prepareNarration(raw({ direct, conversation }), { product, settings: { ...settings, priceMode: "no_price" } }), /không nói giá/);
const unsafe = ["Chỉ ba ngàn đồng.", "Bấm vô giỏ nha."];
assert.throws(() => prepareNarration(raw({ direct: unsafe, conversation: unsafe }), context), /không đúng/);
const safe = prepareNarration(raw({ direct: unsafe, conversation }), context);
assert.equal(safe.voiceChoice, "conversation");
assert.equal(safe.voiceOptions.direct, undefined);
const long = prepareNarration(raw({ direct, conversation }), { product, settings: { ...settings, duration: 30 } });
assert.equal(long.scenes.at(-1).end, long.duration);
assert.throws(() => buildDirectorRequest(context, { ...long, duration: long.duration + 5 }));
console.log("Two-stage API, 7.999đ pot, natural speech selection, price and locked timeline checks passed");
