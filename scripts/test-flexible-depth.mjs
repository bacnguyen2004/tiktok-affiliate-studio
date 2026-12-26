import assert from "node:assert/strict";
import {
  buildNarrationRequest, buildNarrationExpandRequest, narrationNeedsExpand,
  prepareNarration, preferExpandedNarration, assembleLocalPack, renderMasterPrompt,
} from "../src/core/content-engine.js";
import { countSpeech, readTimelineSpeech, speechSeconds } from "../src/core/sales-voice.js";
import { buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { buildChatGptBundle } from "../src/core/chatgpt-manual.js";
import { webRequest } from "../src/core/web-flow.js";

const product = {
  title: "Ấm Siêu Tốc 2.5L GD-ST20 Công Suất 1500W, Bình Đun Nước Siêu Tốc Gia Đình, Đế Điện Rời Tiện Lợi",
  priceDisplay: "₫115.000",
  descriptionRaw: "Dung tích: 2.5L. Công suất: 1500W. Đế điện rời. Dùng cho gia đình. Phù hợp pha trà.",
};
const ctx = { product, settings: { duration: 30, priceMode: "soft_price", usePagePrice: true } };
const first = "Các bác coi cái đế rời nè, lúc rót nước mình nhấc riêng ấm lên, không vướng dây điện. Ấm này hai lít rưỡi, hợp nhà hay đun nước pha cả bình trà. Cái ấm này chưa đến một trăm hai mươi ngàn, các bác ưng thì lấy trong giỏ nha.";
const second = "Các bác coi cái ấm này nè, hai lít rưỡi mà giá chưa đến một trăm hai mươi ngàn. Nhà bác nào hay pha nguyên bình trà cho cả nhà thì lựa cỡ này cho em. Cái ấm này công suất một ngàn năm trăm oát, mà cái đế điện nó rời nha. Ví dụ mình đun nước trong bếp, muốn đem ra phòng khách châm trà thì cứ xách mỗi cái ấm ra thôi. Dây điện ở lại với cái đế. Em để mẫu hai lít rưỡi trong giỏ, các bác vô coi nghen.";

const writer = buildNarrationRequest(ctx);
const read = request => JSON.parse(request.input[1].content[0].text);
const packet = read(writer);
assert.equal(packet.target.preferredMin, 95);
assert.equal(packet.target.preferredMax, 125);
assert.equal(packet.target.mustReachMin, false);
assert.match(packet.target.lengthRule, /23–30 giây/);
assert.match(writer.input[0].content, /95–125 tiếng/);
assert.match(writer.input[0].content, /phần giữa/);
for (const duration of [15, 30]) {
  const config = { ...ctx.settings, duration };
  for (const text of [
    buildGptWebPrompt({ product, ...config }), buildGptProjectPayload({ product, ...config }),
    buildChatGptBundle({ product }, null, config), webRequest({ product, duration, settings: config }),
  ]) {
    assert.equal(text.includes("95–125 tiếng"), duration === 30);
    assert.equal(text.includes("58–66 tiếng"), duration === 15);
  }
}
const make = (text, context = ctx) => prepareNarration(JSON.stringify({
  scripts: { direct: text }, buyerNeed: "Dùng trong gia đình", sellingPoint: "Dung tích",
}), context);
const original = make(first);
const revised = make(second);
assert.deepEqual([countSpeech(first), original.duration, countSpeech(second), revised.duration], [51, 13, 95, 24]);
assert.ok(narrationNeedsExpand(original, 30, writer));
assert.equal(narrationNeedsExpand(revised, 30, writer), false);
assert.equal(narrationNeedsExpand({ voiceScript: "từ ".repeat(80) }, 30, writer), true);
assert.equal(narrationNeedsExpand({ voiceScript: "từ ".repeat(95) }, 30, writer), false);
assert.ok(speechSeconds(second.repeat(2)) > 30);
assert.equal(narrationNeedsExpand({ voiceScript: second.repeat(2) }, 30, writer), false);
assert.equal(narrationNeedsExpand(original, 30, buildNarrationRequest({
  ...ctx, settings: { ...ctx.settings, voiceStyle: "Chỉ viết 3 câu." },
})), false);

const retry = buildNarrationExpandRequest({ writer, shortScripts: { direct: first } });
assert.deepEqual(read(retry).product, packet.product);
assert.deepEqual(read(retry).price, packet.price);
assert.deepEqual(read(retry).variety, packet.variety);
assert.equal(read(retry).shortScripts.direct, first);
assert.equal(read(writer).shortScripts, undefined);
assert.match(read(retry).expandReason, /sceneGoals/);
const stable = "Các bác coi cái ấm này nè, hai lít rưỡi mà giá chưa đến một trăm hai mươi ngàn. Nhà hay có khách, ấm nhỏ đun một lần chỉ được vài ly thì phải đun tiếp. Cái này hai lít rưỡi, bốn năm người pha một lượt là đủ. Công suất một ngàn năm trăm oát, nước lên nhanh, khách khỏi ngồi chờ. Mẫu này các bác lấy trong giỏ nha.";
const grown = make(stable);
assert.ok(preferExpandedNarration(original, grown, writer));
assert.equal(preferExpandedNarration(original, revised, writer), false);
assert.match(writer.input[0].content, /dây nằm chỗ nào/);
assert.match(writer.input[0].content, /Đừng tách câu chỉ để đọc thông số/);
assert.match(read(retry).expandReason, /thao tác mặc định/);
assert.equal(preferExpandedNarration(original, make(first.replace("Cái ấm này chưa", "Mọi người nhìn kỹ mẫu này nha. Cái ấm này chưa")), writer), false);
assert.equal(preferExpandedNarration(original, make(second.replace("mà giá chưa đến một trăm hai mươi ngàn", "đó các bác")), writer), false);
const pack = assembleLocalPack(revised, ctx);
assert.equal(pack.scenes.at(-1).end, 24);
assert.equal(readTimelineSpeech(renderMasterPrompt(pack)).join(" "), second);

const bag = {
  product: { title: "Túi đeo", descriptionRaw: "Có ngăn đựng máy tính. Vải bên ngoài màu xanh. Khóa kéo hai chiều." },
  settings: { duration: 30, priceMode: "no_price" },
};
const draft = make("Túi đeo này có ngăn đựng máy tính nha. Các bác xem trong giỏ nghen.", bag);
assert.ok(narrationNeedsExpand(draft, 30, buildNarrationRequest(bag)));
assert.equal(narrationNeedsExpand(draft, 30, buildNarrationRequest({
  ...bag, product: { title: "Túi đeo", descriptionRaw: "Vải màu xanh." },
})), false);
const enough = make("Vải bên ngoài màu xanh, có ngăn đựng máy tính. Khóa kéo hai chiều luôn nha. Các bác xem trong giỏ nghen.", bag);
assert.equal(narrationNeedsExpand(enough, 30, buildNarrationRequest(bag)), false);
console.log("Flexible script depth, evidence, price, channels and timing passed.");
