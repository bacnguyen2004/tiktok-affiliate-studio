import assert from "node:assert/strict";
import { buildNarrationRequest, buildDirectorRequest, prepareNarration } from "../src/core/content-engine.js";
import { mentionedPoints } from "../src/core/sales-evidence.js";
import { countSpeech } from "../src/core/sales-voice.js";

// Fixture assembled from the two scripts, not a live listing.
const product = {
  title: "Redchef Chảo chống dính bằng gốm đá của dòng biển không chứa PFAS PTFE & PFOA phù hợp với mọi loại bếp",
  priceDisplay: "₫207.190", sold: "5.0K đã được bán",
  specs: "Màu sắc: kem\nBảo hành một năm từ nhà cung cấp.",
  descriptionRaw: "Thành chảo cao, tiện nấu các món có sốt. Dùng được trên bếp ga, bếp điện và bếp từ.\n" +
    Array.from({ length: 25 }, (_, i) => "Mã tham chiếu " + i).join("\n") +
    "\nHướng dẫn vệ sinh: Đợi chảo nguội. Dùng khăn ẩm lau phần dầu còn sót.",
};
const settings = { duration: 30, hook: "auto", usePagePrice: true, priceMode: "soft_price" };
const context = { product, settings };
const packet = (body) => JSON.parse(body.input[1].content[0].text);
const request = buildNarrationRequest(context);
const input = packet(request);
assert.deepEqual(input.product.voiceLines, ["chống dính", "gốm đá", "không chứa PFAS PTFE & PFOA", "mọi loại bếp"]);
assert.match(input.product.points[0].text, /đợi chảo nguội.*khăn ẩm lau/iu);
assert.equal(input.salesBrief, undefined);
assert.doesNotMatch(request.input[0].content, /Cùng số dòng/);
assert.doesNotMatch(JSON.stringify(input), /giá ở câu hai|7 nhịp|8–14/);
assert.equal(packet(buildNarrationRequest({ product, settings: { ...settings, duration: 15 } })).target.min, 58);
for (const descriptionRaw of ["", "Mẹo vệ sinh chảo", "Dễ vệ sinh 100%", "Mẫu 20cm dễ vệ sinh", "Không kèm khăn ẩm lau dầu"]) {
  const other = { title: "Chảo chống dính", descriptionRaw, skus: [{ name: "Mẫu 24cm" }] };
  const data = packet(buildNarrationRequest({ product: other, settings }));
  assert.doesNotMatch(JSON.stringify(data.product.points), /khăn ẩm|dễ vệ sinh/iu, descriptionRaw);
  assert.doesNotMatch(JSON.stringify(data), /Redchef|PTFE|đợi chảo nguội/i);
}

const padded = [
  "Chảo chống dính gốm đá, xài được cả bếp từ, mà tầm giá nào vậy bà?",
  "Cái chảo Redchef này chưa tới hai trăm mười ngàn.",
  "Đáng cân nhắc nếu bà muốn mua một cái chảo để dùng thường xuyên chứ không phải lâu lâu mới lấy ra.",
  "Ở nhà xài bếp ga, lâu lâu nấu trên bếp từ thì vẫn dùng được cái chảo này.",
  "Thân chảo làm cao nữa, đỡ lo thức ăn tràn ra ngoài lúc đảo.",
  "Mua về còn có bảo hành một năm từ nhà cung cấp.",
  "Coi đúng mẫu Redchef trong giỏ nghen.",
];
const rich = [
  "Chưa tới hai trăm mười ngàn mà có chảo Redchef phủ gốm đá chống dính, màu kem nhìn xinh ghê!",
  "Thành chảo cao, ngoài chiên trứng, áp chảo thịt thì làm mấy món có sốt cũng tiện.",
  "Đặc biệt, lớp phủ gốm đá không chứa PTFE. Nấu xong đợi chảo nguội, dùng khăn ẩm lau phần dầu còn sót, đỡ mất công cọ rửa.",
  "Bếp ga, bếp điện hay bếp từ đều xài được.",
  "Thiết kế đẹp mà còn được bảo hành nguyên một năm nữa.",
  "Xem mẫu chảo Redchef trong giỏ nha.",
];
const plain = [
  "Chảo Redchef có lớp phủ gốm đá chống dính.",
  "Bếp ga hay bếp từ đều xài được.",
  "Coi chảo trong giỏ nha.",
];
const raw = (scripts) => JSON.stringify({ buyerNeed: "Nấu ăn", sellingPoint: "Chảo gốm đá", scripts });
for (const key of ["direct", "conversation", "benefit"]) {
  const options = { direct: padded, conversation: plain, benefit: padded };
  if (key === "conversation") options.benefit = plain;
  options[key] = rich;
  const selection = prepareNarration(raw(options), context);
  assert.equal(selection.voiceChoice, key);
  assert.equal(selection.voiceScript, rich.join(" "));
  assert.equal(selection.scenes.at(-1).end, selection.duration);
  assert.deepEqual(packet(buildDirectorRequest(context, selection)).lockedLines.map((line) => line.dialogue), rich);
  const [best, ...rest] = selection.voiceReview;
  assert.equal(best.key, key);
  assert.ok(best.hits.includes("vệ sinh"));
  assert.ok(best.hits.includes("không chứa PTFE"));
  assert.doesNotMatch(best.concerns.join(" "), /Câu giá|Mở thẳng|Rút gọn câu mở/);
  const issues = rest.flatMap((row) => row.concerns).join(" ");
  // Price hook restored: candidates that leave the price out of sentence 1 miss the opening.
  assert.match(issues, /Chưa đúng cách mở/);
  for (const pattern of [/lời khuyên mua/, /loại bếp/, /vệ sinh/]) assert.match(issues, pattern);
}
const pair = raw({ direct: rich, conversation: padded });
assert.equal(prepareNarration(pair, { product, settings: { ...settings, hook: "question" } }).voiceChoice, "conversation");
const byPrice = prepareNarration(pair, { product, settings: { ...settings, hook: "price" } });
assert.match(byPrice.voiceReview.find(row => row.key === "conversation").concerns.join(" "), /Chưa đúng cách mở/);
const wrong = rich.map((s) => s.replace("hai trăm mười", "một trăm"));
const safe = prepareNarration(raw({ direct: wrong, benefit: plain }), context);
assert.equal(safe.voiceChoice, "benefit");
assert.equal(safe.voiceOptions.direct, undefined);
const bag = { title: "Túi hai ngăn", description: "Có ngăn đựng laptop. Dễ vệ sinh." };
const card = packet(buildNarrationRequest({ product: bag, settings })).product;
assert.deepEqual(mentionedPoints(card, "Có ngăn đựng laptop. Có ngăn đựng laptop. Dễ lau."), ["vệ sinh", "ngăn đựng"]);
console.log("Redchef selection, source filtering and scene lock passed (" + countSpeech(rich.join(" ")) + " tiếng)");
