import assert from "node:assert/strict";
import {
  buildNarrationRequest, prepareNarration, assembleLocalPack, cutNarration, narrationNeedsExpand, renderMasterPrompt,
} from "../src/core/content-engine.js";
import { countSpeech, openingFeedback, voiceFeedback, readTimelineSpeech, withCartLine } from "../src/core/sales-voice.js";
import { buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { universalSections, webInstructions } from "../src/core/universal.js";

const product = {
  title: "Hộp Bánh Mứt Inochi - Haru: Chống Bụi, Bảo Quản Đồ Khô, Nâng Tầm Phong Cách Cho Ngôi Nhà Của Bạn",
  priceDisplay: "₫92.600",
  descriptionRaw: "Hộp có các ngăn riêng.",
  skus: ["A", "B", "C"].map((name, i) => ({ name, price: i === 2 ? "₫120.000" : "₫92.600", priceSource: "sku" })),
};
const settings = { duration: 15, priceMode: "soft_price", usePagePrice: true, hook: "auto" };
const ctx = { product, settings };
const old = "Bày mứt với hạt chung một hộp mà vẫn để riêng được không? Hộp Haru chia sẵn từng ngăn nên mỗi món có chỗ riêng mà vẫn bày chung trong một hộp. Nếu đang lựa cho bàn nhà mình, coi trong giỏ kiểu nào vừa chỗ để nha.";
const oldFeedback = voiceFeedback(old, 15);
assert.equal(oldFeedback.count, 48);
assert.match(oldFeedback.notes.join(" "), /Câu hai lặp/);
assert.match(oldFeedback.notes.join(" "), /chốt có 16 tiếng/);
assert.equal(cutNarration(old, 15)[1], "Hộp Haru chia sẵn từng ngăn");
assert.deepEqual(openingFeedback("Mứt với hạt để riêng được không? Hộp có ngăn riêng cho từng món.").notes, []);
assert.match(voiceFeedback("Ghé giỏ xem thử mẫu này rồi mình chọn nha nhé.", 15).notes.join(" "), /chốt có 11 tiếng/);
assert.match(voiceFeedback("Coi mẫu này nè. Ngăn này để riêng bánh với mứt. Bánh với mứt để riêng trong ngăn này. Ghé giỏ xem mẫu nha.", 15).notes.join(" "), /lặp ý/);

const short = "Nhà có khách, bày bánh mứt sao cho gọn bàn trà ta? Hộp bánh mứt Haru của Inochi chia sẵn từng ngăn nè. Mứt một bên, hạt một bên, khỏi bày ra mấy cái dĩa. Ghé giỏ xem thử mẫu Haru nha.";
const support = "Mẫu này còn dùng để bảo quản đồ khô nữa.";
const finished = short.replace("Ghé giỏ", support + " Ghé giỏ");
const raw = (scripts, extraDetail = {}) => JSON.stringify({
  buyerNeed: "Gọn bàn trà", sellingPoint: "Chia ngăn", scripts, extraDetail,
});
assert.equal(countSpeech(finished), 52);
for (const key of ["direct", "benefit", "conversation"]) {
  const candidates = { direct: old, conversation: old, benefit: old, [key]: short };
  const selected = prepareNarration(raw(candidates, { [key]: support }), ctx);
  assert.equal(selected.voiceChoice, key);
  assert.equal(selected.voiceScript, finished);
  assert.equal(selected.voiceReview[0].closingCount, 7);
  // Price hook restored: this fixture opens with a question, so only the missing price hook is noted.
  assert.deepEqual(selected.voiceReview[0].concerns.filter((c) => !/Chưa đúng cách mở|Câu đầu chưa mở bằng giá/.test(c)), []);
  assert.deepEqual(selected.voiceReview[0].hits, ["ngăn riêng", "đựng đồ khô"]);
  assert.equal(selected.scenes.length, 5);
  assert.equal(selected.duration, 15);
  assert.equal(selected.scenes.at(-1).end, selected.duration);
  assert.equal(narrationNeedsExpand(selected, 15), true);
  const prompt = renderMasterPrompt(assembleLocalPack(selected, ctx));
  assert.equal(universalSections(prompt).length, 9);
  assert.equal(readTimelineSpeech(prompt).join(" "), finished);
  assert.match(prompt, /closer view of the same product in place/);
  assert.doesNotMatch(prompt, /extraDetail|52–60|58–66|5–10 tiếng|Nếu đang lựa/);
}
const review = raw({ direct: short }, { direct: support });
assert.equal(prepareNarration(review, ctx, "direct").voiceScript, short);
assert.equal(prepareNarration(review, { product, settings: { ...settings, duration: 30 } }).voiceScript, short);
for (const line of [
  "Tui đã dùng để bảo quản đồ khô rồi.", "Mẫu này còn dùng để bảo quản đồ khô cả năm.",
  "Mẫu này có giá chưa tới chín mươi lăm ngàn.", "Mẫu này có ngăn riêng nữa nè.",
  "Mẫu này còn có khả năng giữ nhiệt nữa.", "Mẫu này bảo quản đồ khô. Chốt ngay nha.",
]) {
  assert.equal(prepareNarration(raw({ direct: short }, { direct: line }), ctx).voiceScript, short);
}
const longCta = finished.replace("Ghé giỏ", "Nếu cả nhà thấy hợp thì ghé giỏ");
assert.equal(prepareNarration(raw({ direct: longCta }), ctx).voiceScript, finished);
assert.equal(prepareNarration(raw({ direct: longCta }), ctx, "direct").voiceScript, longCta);
const padded = old.replace("Nếu đang lựa", "Nếu mọi người có nhu cầu và đang lựa");
assert.equal(prepareNarration(raw({ direct: padded, benefit: finished }), ctx).voiceChoice, "benefit");
const request = buildNarrationRequest(ctx);
const packet = JSON.parse(request.input[1].content[0].text);
assert.equal(packet.variety.address, "các bác");
assert.ok(!("cta" in packet.variety));
assert.match(request.input[0].content, /giỏ hàng TikTok Shop/);
assert.doesNotMatch(request.input[0].content, /and the invitation|trước lời mời/);
const resultLine = "Bày một hộp là gọn cả bàn trà.";
const noCart = short.replace("Ghé giỏ xem thử mẫu Haru nha.", resultLine);
const fourBeats = raw({ direct: noCart }, { direct: support });
const selectedResult = prepareNarration(fourBeats, ctx);
const withClose = withCartLine(noCart.replace(resultLine, support + " " + resultLine));
assert.equal(selectedResult.voiceScript, withClose);
assert.match(selectedResult.scenes.at(-1).dialogue, /giỏ/);
assert.equal(prepareNarration(fourBeats, ctx, "direct").voiceScript, noCart);
assert.equal(packet.price.speak, "soft");
assert.match(packet.price.spokenPhrase, /chưa tới chín mươi lăm ngàn/);
assert.equal(packet.target.min, 58);
assert.equal(packet.target.max, 66);
assert.ok(request.text.format.schema.required.includes("extraDetail"));
const longer = buildNarrationRequest({ product, settings: { ...settings, duration: 30 } });
assert.ok(!longer.text.format.schema.required.includes("extraDetail"));
assert.equal(narrationNeedsExpand({ voiceOptions: { direct: "từ ".repeat(43) } }, 15), true);
assert.equal(narrationNeedsExpand({ voiceOptions: { direct: "từ ".repeat(60) } }, 15), false);
for (const web of [buildGptWebPrompt, buildGptProjectPayload]) {
  const saved = webInstructions(30, true).replace(/syllables as a seller .*? Keep that cart line to one short sentence\./,
    "syllables with an immediate hook and a short friendly invitation to view the cart.");
  const updated = web({ product, duration: 15, systemPrompt: saved + "\nGiữ ánh sáng tự nhiên." });
  assert.match(updated, /Giữ ánh sáng tự nhiên/);
  assert.doesNotMatch(updated, /invitation to view the cart|100–125 syllables/);
  assert.equal(updated.split("Under VIDEO OBJECTIVE").length, 2);
  const systemPrompt = webInstructions(15).replace("58–66", "50–65");
  const prompt = web({ product, duration: 15, systemPrompt });
  assert.match(prompt, /58–66 tiếng/);
  assert.match(prompt, /Tự chọn thứ tự kể/);
  assert.doesNotMatch(prompt, /four beats|bốn nhịp|cân nhắc năm hướng/);
  assert.doesNotMatch(prompt, /như đang bực hộ|chạm đúng điều khách ngán|frustrating expense or hassle/);
  assert.match(prompt, /giỏ hàng TikTok Shop/);
  assert.doesNotMatch(prompt, /50–65|extraDetail/);
  assert.equal(prompt.split("Under VIDEO OBJECTIVE").length, 2);
}
console.log("Haru, CTA, supported additions, manual locks, 15s and 30s targets and Web passed.");
