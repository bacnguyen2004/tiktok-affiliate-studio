import assert from "node:assert/strict";
import { buildNarrationRequest, buildDirectorRequest, cutNarration, prepareNarration, resolvePriceMode } from "../src/core/content-engine.js";
import { voiceFeedback, writerInstructions, speechRange, countSpeech } from "../src/core/sales-voice.js";

const product = {
  title: "Chảo gốm đá Redchef chống dính",
  descriptionRaw: "Thành chảo cao. Đợi chảo nguội rồi dùng khăn ẩm lau dầu. Bảo hành một năm.",
  priceDisplay: "₫207.190",
  skus: ["Trắng 20 cm", "Đen 20 cm", "Đen 24 cm"].map((name,i) => ({
    name, price: i === 2 ? "₫275.952" : "₫207.190", priceSource: "sku",
  })),
};
const settings = { duration: 30, skuIndex: 0, priceMode: "soft_price", writerPhotos: true };
const images = Array.from({length:8}, (_,i) => ({dataUrl:"photo-" + i}));
const context = { product, settings, images, character: {name:"Min",images:[{dataUrl:"presenter-image"}]} };
const price = "chưa tới hai trăm mười ngàn";
// Page price is spoken even when one variant costs more. Do not read each variant price.
assert.match(resolvePriceMode(product,"soft_price",{ usePagePrice:true }).phrase, /chưa tới hai trăm mười ngàn/);
const shared = { ...product, skus: product.skus.slice(0, 2) };
assert.match(resolvePriceMode(shared,"soft_price",{ usePagePrice:true }).phrase, /chưa tới hai trăm mười ngàn/);
assert.equal(resolvePriceMode(product,"soft_price",settings).phrase, price);
for (const duration of [15,30]) {
  const body = buildNarrationRequest({...context, settings:{...settings, duration}});
  const [instructions,data] = body.input;
  assert.ok(instructions.content.startsWith(writerInstructions(duration)));
  assert.match(instructions.content, /TikTok Shop Affiliate Creator Việt Nam/);
  assert.match(instructions.content, /một bản thoại|scripts\.direct/i);
  assert.doesNotMatch(instructions.content, /scripts\.conversation|scripts\.benefit/);
  assert.match(instructions.content, /mở bằng đúng cụm giá|spokenPhrase/i);
  assert.doesNotMatch(instructions.content, /Ngại\/Ngán|Mặc định không cần xưng hô|Cuốn sổ|1\. Chưa tới năm chục/);
  assert.match(instructions.content, /Universal Product Creative System/);
  assert.deepEqual(speechRange(duration), duration === 15 ? { min: 50, max: 65 } : { min: 0, max: Infinity });
  const schema = body.text.format.schema.properties.scripts;
  assert.deepEqual(Object.keys(schema.properties), ["direct"]);
  assert.deepEqual(Object.values(schema.properties).map(s => s.type), ["string"]);
  assert.equal(data.content.length,7);
  assert.ok(data.content.slice(1).every(part => part.type === "input_image" && part.detail === "low"));
  assert.doesNotMatch(JSON.stringify(body),/presenter-image|photo-6|lockedLines|salesBrief|Master Prompt V[56]|Character Lock/);
}
assert.equal(buildNarrationRequest({...context,settings:{...settings,writerPhotos:false}}).input[1].content.length,1);
const pitch = "Chảo gốm đá Redchef mà chưa tới hai trăm mười ngàn nè! Thành chảo cao nên khi chiên trứng, áp chảo thịt hay làm món có sốt đều tiện, nấu xong đợi chảo nguội rồi lấy khăn ẩm lau phần dầu còn sót, đỡ mất công đứng cọ rửa sau bữa ăn. Mẫu này còn được bảo hành một năm. Xem chảo Redchef trong giỏ nha.";
const other = "Chảo này có thành cao, tiện nấu món có sốt. Xem trong giỏ nha.";
const raw = text => JSON.stringify({buyerNeed:"Nấu ăn", sellingPoint:"Thành cao", scripts:{direct:other, benefit:text}});
const pack = prepareNarration(raw(pitch), context);
assert.equal(pack.voiceChoice,"benefit");
assert.equal(pack.voiceScript,pitch);
assert.ok(pack.scenes.every(s=>s.end>s.start && countSpeech(s.dialogue)<=32));
assert.equal(pack.scenes.at(-1).end, pack.duration);
const director = buildDirectorRequest(context,pack);
assert.equal(JSON.parse(director.input[1].content[0].text).lockedLines.map(s=>s.dialogue).join(" "),pitch);
assert.equal(prepareNarration(raw(pitch),context,"direct").voiceScript,other);
assert.throws(()=>prepareNarration(raw(pitch.replace(price,"ba ngàn đồng")),context,"benefit"),/không đúng/);
for (const phrase of [price,"hai trăm lẻ bảy ngàn một trăm chín mươi đồng","tầm một triệu hai trăm ngàn"]) {
  const long = "Mẫu chảo chống dính này xài được cả bếp từ mà giá " + phrase + " là có ngay chảo thành cao để làm mấy món có sốt rồi.";
  const cuts = cutNarration(long,30);
  assert.ok(cuts.some(s => s.includes(phrase)));
  if (countSpeech(long) > 32) assert.ok(cuts.length > 1);
  assert.equal(cuts.join(" "),long);
}
assert.match(voiceFeedback("Quai đeo tháo ra được. Quai đeo tháo ra được! Xem túi trong giỏ nha.",15).notes.join(" "),/bị lặp/);
console.log("Prose, examples, SKU, product-only photos, ranking, approval and speech preservation passed.");
