import assert from "node:assert/strict";
import { assembleLocalPack, renderMasterPrompt } from "../src/core/content-engine.js";
import { readTimelineSpeech, replaceTimelineSpeech } from "../src/core/sales-voice.js";
import { planCutaways, refreshUniversal, universalSections } from "../src/core/universal.js";

// A short middle reaction can help. The duration of the actual take controls whether it fits.
for (const duration of [15, 30]) {
  const scale = duration / 15;
  const moments = [0, 2, 4, 5, 7.5, 8, 10, 12, 15];
  const scenes = moments.slice(1).map((end, i) => ({
    start: moments[i] * scale, end: end * scale, visual: "Item " + i,
    cutaway: "Context " + i, spoken: "voiceover",
  }));
  const select = list => planCutaways(list, duration).map(s => s.visual);
  assert.deepEqual(select(scenes), [
    "Item 0", "Context 1", "Item 2", "Context 3", "Item 4", "Item 5", "Item 6", "Item 7",
  ]);
  assert.equal(select(scenes.map(s => ({ ...s, manualVisual: true })))[1], "Item 1");
  assert.equal(select(scenes.map(s => ({ ...s, spoken: "dialogue" })))[1], "Item 1");
  assert.equal(select(scenes.map(s => ({ ...s, cutaway: "" })))[1], "Item 1");
  assert.equal(select(scenes.map(s => ({ ...s, cutaway: "Split screen" })))[1], "Item 1");
  assert.equal(select(scenes.map(s => ({ ...s, cutaway: "Item 7" })))[1], "Item 1");
}

// Reproduce the original 15s timing and keep all four approved lines unchanged.
const lines = [
  "Máy cạo lông mình đang cầm giá chưa tới một trăm sáu mươi ngàn.",
  "Ai hay đi xa thì máy này nhỏ gọn, bỏ túi đồ cá nhân tiện lắm.",
  "Có khóa du lịch để tránh bật máy nhầm trong túi.",
  "Mọi người ngó thử mẫu này trong giỏ nha.",
];
const seconds = [0, 4.2, 8.9, 12.2, 15];
const visuals = [
  "Show the shaver in her hand.", "Keep the whole shaver beside the open pouch.",
  "Show the photographed control button in its original state.", "Hold on the visible shaver until the final frame.",
];
const pack = assembleLocalPack({
  duration: 15, hasProductPhotos: true,
  scenes: lines.map((dialogue, i) => ({ dialogue, start: seconds[i], end: seconds[i + 1] })),
  visualIdeas: lines.map((phrase, i) => ({
    phrase, visual: visuals[i], spoken: "voiceover", beat: "Shot " + i, requiresPhoto: i === 2,
    cutaway: ["Other opening", "Travel reaction", "", "Closed pouch"][i],
  })),
}, { product: { title: "ALLTOU" }, settings: { duration: 15 } });
const prompt = renderMasterPrompt(pack);
const parts = universalSections(prompt);
assert.equal(parts.length, 9);
assert.deepEqual(readTimelineSpeech(prompt), lines);
assert.deepEqual(pack.scenes.map(s => s.visual), visuals);
assert.doesNotMatch(parts[5], /Other opening|Travel reaction|Closed pouch/);
assert.match(parts[8], /70–90%/);
const edited = [...lines];
edited[3] = "Xem thêm trong giỏ nha.";
pack.scenes[3].dialogue = edited[3];
const refreshed = refreshUniversal(pack, replaceTimelineSpeech(prompt, edited));
assert.deepEqual(readTimelineSpeech(refreshed), edited);
assert.match(refreshed, /keeps the product clearly visible/);
assert.match(refreshed, /through the final frame/);
console.log("Product visibility, timed alternatives, manual edits and ALLTOU dialogue OK");
