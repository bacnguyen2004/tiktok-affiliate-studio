import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyVideoQualityRules, assembleLocalPack, prepareNarration, renderMasterPrompt,
  resolvePriceMode, reviewMasterPrompt, spokenPriceAmounts,
} from "../src/core/content-engine.js";
import { buildGrokChatText } from "../src/core/grok-chat.js";
import { adaptWebRules } from "../src/core/gpt-web.js";
import { readTimelineSpeech } from "../src/core/sales-voice.js";
import { previousWebInstructions, universalSections } from "../src/core/universal.js";
import { validateWebReply } from "../src/core/web-flow.js";
import { PRESENTER_PRESENCE_RULE, MULTI_SHOT_RULE } from "../src/core/video-quality.js";

for (const name of ["bear-efs-4h30d", "cwell-c05", "hodekt", "tet-han-hoan"]) {
  const source = readFileSync(new URL("../docs/samples/" + name + "-v6.txt", import.meta.url), "utf8").trim();
  assert.equal(validateWebReply(source, 15), source);
  assert.equal(applyVideoQualityRules(source), source);
  assert.ok(!reviewMasterPrompt(source).some(n => n.status === "fail"), name);
}

const product = { title: "Ấm siêu tốc GD-ST20 2.5L 1500W", priceDisplay: "₫115.000" };
const thoughts = [
  ["Nhà các bác buổi sáng có hay phải nấu nước hai lần không?", "The complete kettle is easy to recognize beside the breakfast cups."],
  ["Cái ấm siêu tốc này đựng được tới hai lít rưỡi lận.", "The size of the kettle is clear alongside the cups."],
  ["Người thì pha cà phê, người thì ăn mì, mình nấu một lượt cho tiện.", "A bowl and coffee cup give context to the kettle at breakfast."],
  ["Công suất của ấm là một ngàn năm trăm oát.", "The kettle stays fully visible in its original state."],
  ["Mà cái ấm này giá chưa tới một trăm hai mươi ngàn.", "The complete kettle stands out against the kitchen counter."],
  ["Các bác coi mẫu này trong giỏ nha.", "The full kettle remains recognizable beside the cups."],
];
for (const duration of [15, 30]) {
  const rules = adaptWebRules(previousWebInstructions(duration) + "\nMy custom note", duration);
  assert.match(rules, /Choose the shots freely/);
  assert.ok(rules.endsWith("My custom note"));
  const rows = duration === 15 ? thoughts.filter((_, i) => i !== 3) : thoughts;
  const lines = rows.map(([line]) => line);
  const raw = JSON.stringify({
    scripts: { direct: lines.join(" ") }, buyerNeed: "Nấu nước buổi sáng", sellingPoint: "Hai lít rưỡi",
    sceneGoals: rows.map(([line, visual], i) => ({
      phrase: line.split(" ").slice(0, 5).join(" "), visual, spoken: i === 1 ? "dialogue" : "voiceover",
    })),
    direction: { productLabel: "GD-ST20 electric kettle", creative: "Show how one kettle fits a shared breakfast.", environment: "A lived-in kitchen in morning light." },
  });
  for (const format of ["hybrid", "hands", "product"]) {
    const settings = { format, duration, writerPhotos: true, priceMode: "soft_price", usePagePrice: true };
    const ctx = { product, settings, price: resolvePriceMode(product, settings.priceMode, settings),
      character: { images: ["face"] }, images: [{ dataUrl: "kettle" }] };
    const pack = assembleLocalPack(prepareNarration(raw, ctx, "direct"), ctx);
    const prompt = renderMasterPrompt(pack);
    const parts = universalSections(prompt);
    assert.equal(parts.length, 9);
    assert.match(parts[2], /Choose the shots freely/);
    assert.match(parts[6], /A shot may span several lines/);
    assert.ok(!prompt.includes(MULTI_SHOT_RULE) && !prompt.includes(PRESENTER_PRESENCE_RULE));
    assert.deepEqual(readTimelineSpeech(prompt), lines);
    assert.deepEqual(pack.scenes.map(s => s.spoken), rows.map((_, i) => i === 1 && format === "hybrid" ? "dialogue" : "voiceover"));
    assert.ok(pack.scenes.every((s, i) => s.visual === rows[i][1]));
    if (format === "product") assert.match(parts[3], /No person and no hands/);
    if (format === "hands") assert.match(parts[3], /Hands-only/);
    const viaWeb = validateWebReply(prompt, duration);
    assert.deepEqual(readTimelineSpeech(viaWeb), lines);
    assert.equal(applyVideoQualityRules(viaWeb), viaWeb);
    assert.equal(buildGrokChatText({ masterPrompt: applyVideoQualityRules(prompt) }), prompt.trim());
    if (duration === 15) assert.equal(pack.duration, 15);
    else assert.ok(pack.duration > 15 && pack.duration < 30);
  }
}
assert.deepEqual(spokenPriceAmounts("Cỡ ba mươi nhân sáu mươi xen ti mét, giá cỡ ba mươi ngàn."), [30000]);
assert.deepEqual(spokenPriceAmounts("Cỡ ba mươi xen ti mét."), []);
console.log("Creative Freedom OK for both presets, three presenter modes and four original V6 prompts");
