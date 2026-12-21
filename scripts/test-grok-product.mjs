import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildGrokProductPrompt } from "../src/core/grok-product.js";
import { inspectClipboardPrompt } from "../src/core/clipboard-prompt.js";
import { extractVoiceoverPreview } from "../src/core/split-scenes.js";
import { readTimelineSpeech } from "../src/core/sales-voice.js";
import { parseAndNormalizeDirectorResponse, withClipShots, directorPlanStats, restoreScenePrompt } from "../src/core/director-scenes.js";
import { buildGrokChatText } from "../src/core/grok-chat.js";

const sample = readFileSync(new URL("../docs/samples/grok-kho-muc-200g-30s.txt", import.meta.url), "utf8");
const raw = sample.replace("PRODUCT REFERENCE", "### 1. PRODUCT IDENTITY LOCK")
  .replace("Selected SKU:", "Appearance lock:")
  .replace("hấp nước dừa", "hấp nước dừa (Tặng 1 chai tương ớt khi mua 2 hủ)")
  .replace("ENVIRONMENT", "### 3. ENVIRONMENT")
  .replace("shelf edge", "shelf edge; sealed bags stay the hero")
  .replace("VIDEO STORY", "### 4. VIDEO TIMELINE")
  .replace(/^(\d+[.\d]*–[.\d]+ seconds)$/gm, "**$1 — Product moment**\nHands lift the jar and open the lid.")
  .replace("CAMERA AND VISUAL STYLE", "### 5. PHYSICAL REALISM LOCK")
  .replace("AUDIO AND VOICE PERFORMANCE", "### 7. AUDIO")
  .replace("ESSENTIAL REQUIREMENTS", "### 8. CONTENT COMPLIANCE");
assert.ok(inspectClipboardPrompt(raw).ok);
assert.equal(extractVoiceoverPreview(raw).totalSyllables, 107);
const result = buildGrokProductPrompt(raw, { hasCharacter: true });
assert.equal(readTimelineSpeech(result).length, 7);
assert.deepEqual(readTimelineSpeech(result), readTimelineSpeech(sample));
assert.deepEqual(result.match(/\d+(?:\.\d+)?–[\d.]+ seconds/g), raw.match(/\d+(?:\.\d+)?–[\d.]+ seconds/g));
const audio = text => text.split("AUDIO AND VOICE PERFORMANCE")[1].split("ESSENTIAL REQUIREMENTS")[0];
assert.equal(audio(result), audio(sample));
assert.deepEqual(result.match(/^(?:Open on the product|Hard cut)\..+$/gm), sample.match(/^(?:Open on the product|Hard cut)\..+$/gm));
assert.equal(result.match(/^Hard cut\./gm).length, 6);
assert.equal(result.match(/Product-only view; no hands in frame/g).length, 6);
assert.equal(buildGrokProductPrompt(raw).match(/Product-only view; no hands in frame/g).length, 7);
assert.match(result, /Selected SKU: Hủ 200g\./);
assert.doesNotMatch(result, /sealed bags|Tặng 1 chai|Hands lift|open the lid/i);
assert.equal(buildGrokChatText({ masterPrompt: result }), result);
assert.equal(buildGrokProductPrompt(raw.replace('"Hủ này', 'Hủ này')), null);
assert.doesNotMatch(buildGrokProductPrompt(raw), /uploaded character photo|presenter stands/i);

const dialogue = ["Hủ này chưa tới chín mươi lăm ngàn nha.", "Mình ghé giỏ xem nghen."];
const plan = parseAndNormalizeDirectorResponse(JSON.stringify({
  scenes: dialogue.map(line => ({ dialogue: line, shots: [
    { subject: "hands", angleEn: "Hands rotate the jar" },
    { subject: "product", angleEn: "A hand opens the lid" },
  ] })),
}));
const full = buildGrokProductPrompt(plan.masterSummary);
assert.deepEqual(readTimelineSpeech(full), dialogue);
assert.match(full, /One warm, close Southern Vietnamese female voice/);
assert.doesNotMatch(full, /GPT đạo diễn|góc quay|rotate the jar|opens the lid|Hard cut|front three-quarter/);
const edited = plan.masterSummary.replace("chín mươi lăm", "tám mươi ba");
assert.match(buildGrokProductPrompt(edited), /tám mươi ba/);
const fresh = parseAndNormalizeDirectorResponse(JSON.stringify({ scenes: dialogue.map(dialogue => ({ dialogue })) }), { useProductShots: true });
assert.equal(fresh.totalShots, 7);
assert.deepEqual(readTimelineSpeech(buildGrokProductPrompt(fresh.masterSummary)), dialogue);
const clips = withClipShots([10, 10, 10].map((durationSec, i) => ({ durationSec, dialogue: "Câu " + i })));
assert.deepEqual(clips.map(c => c.includeCharacterPhotos), [true, false, false]);
assert.equal(directorPlanStats(clips).totalShots, 7);
assert.deepEqual(clips.map(c => c.shots.map(sh => sh.timeRange)), [
  ["0-2.8s", "2.8-6.9s", "6.9-10s"], ["0-1.1s", "1.1-5s", "5-10s"], ["0-0.3s", "0.3-5.8s", "5.8-10s"],
]);
assert.match(clips[2].grokPrompt, /One warm, close Southern Vietnamese female voice/);
assert.match(clips[2].grokPrompt, /Voiceover:\n"Câu 2"/);
assert.doesNotMatch(clips[2].grokPrompt, /Hard cut|front three-quarter|character photo/i);
assert.match(clips[0].grokPrompt, /Dialogue:\n"Câu 0"/);
const restored = restoreScenePrompt(clips[2], { hasCharacter: true, totalScenes: 3 });
assert.match(restored.grokPrompt, /"Câu 2"/);
assert.doesNotMatch(restored.grokPrompt, /front three-quarter|Hard cut/);
assert.ok(restored.shots.every((shot) => !/three-quarter/.test(shot.angleEn)));
for (const [i, clip] of withClipShots(plan.scenes).entries()) {
  assert.doesNotMatch(clip.grokPrompt, /rotate the jar|opens the lid/);
  assert.ok(clip.grokPrompt.includes(dialogue[i]));
}
console.log("Grok visual rewrite preserves speech, timestamps and audio for pasted and Director scripts.");
