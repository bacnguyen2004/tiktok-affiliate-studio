// v3.2.0 regression: split a 30s V7 Master Prompt into two standalone 15s single-shot prompts (Cảnh 1 + Cảnh 2).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assembleLocalPack, renderMasterPrompt, applyVideoQualityRules, ensureOnCameraCharacter,
} from "../src/core/content-engine.js";
import { fitGrokDuration, enforceGrokDuration, spokenSyllables } from "../src/core/grok-timing.js";
import {
  splitPromptIntoTwoScenes, parseStoryBeats, isSingleShotPrompt, SINGLE_SHOT_RULE, PART2_CONTINUITY_NOTE,
} from "../src/core/split-scenes.js";
import { MULTI_SHOT_RULE, LEGACY_MULTI_SHOT_RULE_V313 } from "../src/core/video-quality.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

// The user's kettle script (v3.1.4 video, 26s, cut off on "trọ").
const kettleLines = [
  "Các bác khoan lướt nhé, nhà nào hay cần nước nóng để pha trà, cà phê hay nấu mì thì xem em này đã.",
  "Nguyên chiếc ấm GD-ST20 dung tích 2,5 lít, một lần đun đủ dùng cho cả nhà hoặc góc làm việc,",
  "mà công suất 1500W nên lên nước khá nhanh, đỡ phải chờ lâu.",
  "Ấm có đèn báo hoạt động nhìn rất dễ, với lại thiết kế đế điện rời nên đặt gọn, dùng hằng ngày ở gia đình, văn phòng hay phòng trọ đều tiện.",
  "Cho nên là các bác bấm ngay vào giỏ hàng góc trái giúp em nha.",
];
function kettlePrompt(lines = kettleLines, cuts = [0, 5.9, 11.3, 14.5, 22.3, 26]) {
  const scenes = lines.map((dialogue, i) => ({ dialogue, start: cuts[i], end: cuts[i + 1] }));
  const sceneGoals = lines.map((l, i) => ({ phrase: l.split(" ").slice(0, 3).join(" "), spoken: i === 2 || i === 3 ? "voiceover" : "dialogue", visual: "The kettle stands on the counter." }));
  const pack = assembleLocalPack({ duration: cuts[cuts.length - 1], durationSec: cuts[cuts.length - 1], scenes, sceneGoals }, {
    product: { title: "Ấm siêu tốc GD-ST20 2.5L" },
    character: { name: "Min", images: ["data:image/png;base64,AAAA"] },
    settings: { format: "hybrid", duration: 30 },
  });
  return applyVideoQualityRules(renderMasterPrompt(pack));
}

const words = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s,]/gu, " ").split(/\s+/).filter(Boolean);
function spokenOf(prompt) {
  const story = prompt.split("\nVIDEO STORY\n")[1].split("\nCAMERA AND VISUAL STYLE")[0];
  return parseStoryBeats(story).beats.flatMap((b) => b.speech);
}
function ranges(prompt) {
  const story = prompt.split("\nVIDEO STORY\n")[1].split("\nCAMERA AND VISUAL STYLE")[0];
  return parseStoryBeats(story).beats.map((b) => [b.start, b.end]);
}

function checkSplit(name, master, { balanced = true } = {}) {
  const r = splitPromptIntoTwoScenes(master);
  ok(r.ok, name + ": split ok (" + r.reason + ")");
  const original = spokenOf(master);
  const joined = [...spokenOf(r.scene1), ...spokenOf(r.scene2)].join(" ");
  assert.deepEqual(words(joined), words(original.join(" ")), name + ": all spoken words preserved in order");
  checks += 1;
  ok(spokenOf(r.scene1).length >= 1 && spokenOf(r.scene2).length >= 1, name + ": both parts have speech");
  for (const [label, scene] of [["scene1", r.scene1], ["scene2", r.scene2]]) {
    ok(/^Create a complete 15-second vertical 9:16 Vietnamese TikTok Shop affiliate video in a single generation\./m.test(scene), name + " " + label + ": 15-second objective");
    const rg = ranges(scene);
    ok(rg.length >= 1 && rg[0][0] === 0 && rg[rg.length - 1][1] === 15, name + " " + label + ": timestamps span 0–15");
    ok(rg.every(([a, b], i) => b > a && (i === 0 || Math.abs(a - rg[i - 1][1]) < 0.11)), name + " " + label + ": timestamps continuous");
    ok(!scene.includes("3 to 4 clean shots") && !scene.includes(MULTI_SHOT_RULE) && !scene.includes(LEGACY_MULTI_SHOT_RULE_V313)
      && !/\bUse \d+ to \d+ (?:clean |distinct )?(?:camera )?shots\b/i.test(scene) && !/instant cuts/i.test(scene)
      && !/does not mean one continuous shot/i.test(scene), name + " " + label + ": zero multi-cut instructions remain");
    ok(scene.includes(SINGLE_SHOT_RULE), name + " " + label + ": single-shot rule present");
    ok(/ZERO crossfades, ZERO dissolves, ZERO ghost overlays/.test(scene), name + " " + label + ": zero crossfades stated");
    for (const heading of ["PRODUCT REFERENCE", "CHARACTER", "ENVIRONMENT", "AUDIO AND VOICE PERFORMANCE", "ESSENTIAL REQUIREMENTS"]) {
      ok(scene.includes("\n" + heading + "\n"), name + " " + label + ": keeps " + heading);
    }
    ok(/never levitate/.test(scene) && /Never print, morph, or hallucinate/.test(scene) && /NEVER point with an extended index finger/.test(scene)
      && /never freeze or hold a static still frame/.test(scene), name + " " + label + ": keeps anti-levitation, anti-morph, no-pointing, no-freeze rules");
    ok(!/\b\d+(?:\.\d+)?–(?:2[6-9]|30)(?:\.\d+)? seconds/.test(scene), name + " " + label + ": no timestamp beyond 15s");

    // Sending to Grok must not re-inject multi-cut or stretch to 30s.
    const sent = enforceGrokDuration(applyVideoQualityRules(ensureOnCameraCharacter(scene)), { preset: 30 });
    ok(!sent.includes("3 to 4 clean shots") && !/instant cuts/i.test(sent), name + " " + label + ": pre-send rules keep single shot");
    ok(sent.includes(SINGLE_SHOT_RULE), name + " " + label + ": pre-send keeps single-shot rule");
    ok(/Create a complete 15-second/.test(sent) && !/Create a complete 30-second/.test(sent), name + " " + label + ": not inflated to 30s");
    ok(fitGrokDuration(scene.replace(/15-second/, "26-second"), { preset: 30 }) === scene.replace(/15-second/, "26-second"),
      name + " " + label + ": fitGrokDuration leaves single-shot prompts alone");
    ok(applyVideoQualityRules(sent) === sent, name + " " + label + ": pre-send rules idempotent");
  }
  ok(r.scene2.includes(PART2_CONTINUITY_NOTE), name + ": Part 2 continuity note present");
  ok(!r.scene1.includes(PART2_CONTINUITY_NOTE), name + ": Part 1 has no Part 2 note");
  ok(isSingleShotPrompt(r.scene1) && isSingleShotPrompt(r.scene2), name + ": isSingleShotPrompt detects parts");
  ok(!isSingleShotPrompt(master), name + ": original is not single-shot");
  if (balanced) {
    ok(Math.abs(r.stats.scene1Syllables - r.stats.scene2Syllables) <= 14, name + ": parts balanced by syllables ("
      + r.stats.scene1Syllables + "/" + r.stats.scene2Syllables + ")");
  }
  return r;
}

const kettle = kettlePrompt();
ok(kettle.includes(MULTI_SHOT_RULE), "kettle master prompt carries the v3.1.4 multi-shot rule before splitting");
const kr = checkSplit("kettle", kettle);
ok(kr.stats.totalSyllables >= 112, "kettle total spoken syllables counted expanded (" + kr.stats.totalSyllables + ")");
ok(kr.stats.scene1Syllables <= 58 && kr.stats.scene2Syllables <= 66, "kettle parts balanced as far as whole clauses allow (" + kr.stats.scene1Syllables + "/" + kr.stats.scene2Syllables + ")");
ok(spokenOf(kr.scene2).join(" ").endsWith("Cho nên là các bác bấm ngay vào giỏ hàng góc trái giúp em nha."), "kettle closing CTA stays at the end of Cảnh 2");
ok(spokenOf(kr.scene1)[0] === kettleLines[0], "kettle hook starts Cảnh 1");

// A shorter, well-paced 30s script (~95 syllables) should balance into whole beats near 45–55 each.
const shortLines = [
  "Các bác khoan lướt nhé, nhà nào hay cần nước nóng để pha trà hay nấu mì thì xem chiếc ấm này đã.",
  "Ấm dung tích lớn, một lần đun đủ dùng cho cả nhà hoặc góc làm việc,",
  "công suất cao nên lên nước khá nhanh, đỡ phải chờ lâu.",
  "Đế điện rời nên đặt gọn, dùng hằng ngày ở gia đình hay văn phòng đều tiện.",
  "Các bác bấm ngay vào giỏ hàng góc trái giúp em nha.",
];
const sr = checkSplit("balanced", kettlePrompt(shortLines, [0, 6, 12, 17, 24, 30]));
ok(!sr.stats.clauseSplit, "balanced script splits on a beat boundary");
ok(sr.stats.scene1Syllables >= 35 && sr.stats.scene2Syllables >= 30, "balanced parts are substantial");

// ChatGPT Web style draft with markdown-free headings still splits; failure cases are reported cleanly.
ok(splitPromptIntoTwoScenes("").ok === false, "empty prompt returns ok:false");
ok(splitPromptIntoTwoScenes("VIDEO OBJECTIVE\n\nHello").reason === "no_video_story", "missing VIDEO STORY returns ok:false");
const again = splitPromptIntoTwoScenes(kettle);
assert.equal(again.scene1, kr.scene1, "split is deterministic");
checks += 1;

// Wiring checks.
const grok = read("src/background/grok.js");
ok(/msg\.promptOverride/.test(grok), "grok.js accepts promptOverride");
ok(/msg\.singleShot === true \|\| isSingleShotPrompt\(promptText\)/.test(grok), "grok.js detects single-shot sends");
ok(/const preset = singleShot \|\|/.test(grok), "grok.js uses 15s preset for single-shot sends");
const video = read("src/panel/video.js");
ok(/promptOverride: scenePrompt/.test(video) && /singleShot: true/.test(video) && /scenePart: part/.test(video), "video panel sends promptOverride + singleShot + scenePart");
ok(/sourceImageUrls: selectedImages/.test(video) && /characterDataUrls,/.test(video), "video panel sends product + character photos");
const html = read("src/sidepanel.html");
ok(html.includes('<option value="30-split">30 giây — Tách 2 cảnh × 15s (Đẹp nhất cho Grok)</option>'), "duration option 30-split present");
ok(html.includes('<option value="30">30 giây</option>') && html.includes('<option value="15">15 giây (Ổn định nhất cho Grok)</option>'), "30 and 15 options intact");
for (const id of ["split-scenes-box", "split-scenes-badge", "textarea-scene1", "textarea-scene2", "split-scene1-badge", "split-scene2-badge",
  "btn-copy-scene1", "btn-copy-scene2", "grok-split-send-bar", "btn-send-grok-scene1", "btn-send-grok-scene2"]) {
  ok(html.includes('id="' + id + '"'), "HTML has #" + id);
}
ok(html.includes("Sao chép Cảnh 1") && html.includes("Sao chép Cảnh 2"), "copy buttons labelled");
ok(html.includes("Gửi Cảnh 1 (15s) → Grok") && html.includes("Gửi Cảnh 2 (15s) → Grok"), "send buttons labelled");
const promptJs = read("src/panel/prompt.js");
ok(!/Number\(\$\("select-duration"\)\?\.value/.test(promptJs), "prompt panel maps 30-split to 30 instead of NaN");
ok(/refreshSplitScenes\(\)/.test(promptJs), "prompt panel refreshes split view");
ok(JSON.parse(read("manifest.json")).version === "3.2.0" && JSON.parse(read("package.json")).version === "3.2.0", "version 3.2.0");
ok(spokenSyllables("GD-ST20") === 6, "expanded syllable counting still available");

console.log("Split 2 × 15s scenes OK: " + checks + " checks");
