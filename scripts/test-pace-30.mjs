import assert from "node:assert/strict";
import { assembleLocalPack, prepareNarration, renderMasterPrompt, resolvePriceMode } from "../src/core/content-engine.js";
import { countSpeech, speechSeconds } from "../src/core/sales-voice.js";
const lines = `Ơ kìa, nồi không bắt từ đâu cần cất xó, các bác ơi!
Miễn là nồi dùng được trên bếp điện, đặt lên bếp hồng ngoại này nấu tiếp.
Nồi canh, chảo chiên ở nhà, khỏi sắm lại cả bộ.
Đang chiên mà muốn hạ nhiệt?
Bảng có chữ tiếng Việt, nhìn rồi chạm chỉnh luôn.
Không phải đổi nồi, mà nguyên chiếc bếp này gần ba trăm thôi á!
Các bác đang kiếm thêm bếp nấu ở nhà thì bấm giỏ hàng góc trái nha.`.split('\n');
const product = { title: 'Bếp hồng ngoại đơn', priceDisplay: '₫295.000', skus: [{ name: 'Mặc định', price: '₫295.000', priceSource: 'sku' }] };
const promptOf = (p) => { const r = renderMasterPrompt(p); return typeof r === "string" ? r : (r.prompt || r.text || JSON.stringify(r)); };
const out = {};
for (const duration of [15, 30]) {
  const settings = { format: "hybrid", duration, writerPhotos: true, priceMode: "auto", usePagePrice: true };
  const ctx = { product, settings, price: resolvePriceMode(product, settings.priceMode, settings), character: { images: ["face"] }, images: [{ dataUrl: "x" }] };
  const raw = JSON.stringify({ scripts: { direct: lines.join(" ") }, buyerNeed: "Nấu ăn", sellingPoint: "Không kén nồi", sceneGoals: lines.map((l) => ({ phrase: l.split(" ").slice(0, 5).join(" "), visual: "The whole cooktop is clearly visible on the counter.", spoken: "voiceover" })), direction: { productLabel: "Bếp hồng ngoại đơn" } });
  const pack = assembleLocalPack(prepareNarration(raw, ctx, "direct"), ctx);
  out[duration] = { pack, prompt: promptOf(pack) };
}
const flex = out[30];
assert.equal(countSpeech(flex.pack.voiceScript), 86, "t76u has 86 syllables");
assert.ok(flex.pack.duration >= 21 && flex.pack.duration <= 23, "t76u flexible duration ~21-23s, got " + flex.pack.duration);
assert.equal(flex.pack.duration, speechSeconds(flex.pack.voiceScript));
const sylPerSec = 86 / flex.pack.duration;
assert.ok(sylPerSec >= 3.7 && sylPerSec <= 4.1, "t76u pace near Grok 3.9 overall, got " + sylPerSec);
assert.equal(out[15].pack.duration, 15, "15s preset stays 15s");
assert.ok(out[15].prompt.includes("speak a little briskly"), "15s Grok pace is slightly brisk");
assert.ok(!out[30].prompt.includes("speak a little briskly"), "30s Grok pace unchanged");
assert.equal(speechSeconds(lines.join(" "), 15), 21, "15s preset keeps its previous estimate");
for (const [d, o] of Object.entries(out)) {
  const p = o.prompt;
  assert.ok(p.includes("Keep one steady Vietnamese speaking pace throughout; brief breaks at punctuation only."), d + ": steady pace rule present");
  assert.ok(!/unhurried, like a calm voice note/.test(p), d + ": no unhurried voice note");
  assert.ok(!/pace and pauses around each thought/.test(p), d + ": no pace-shaping cue");
  assert.ok(!/rhythm that feel spontaneous/.test(p), d + ": rhythm no longer spontaneous");
  assert.ok(!/Timestamps guide the pictures only|The timings guide speech/.test(p), d + ": timestamp wording consistent");
  assert.ok(/Timestamps align (the )?pictures with (the )?speech/.test(p), d + ": timestamps align pictures");
}
console.log("Pace 30 passed", { t76u: flex.pack.duration, sylPerSec: sylPerSec.toFixed(2) });
