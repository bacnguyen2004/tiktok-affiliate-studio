// v3.2.0 regression: split a 30s V7 Master Prompt into two standalone 15s single-shot prompts (Cảnh 1 + Cảnh 2).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assembleLocalPack, renderMasterPrompt, applyVideoQualityRules, ensureOnCameraCharacter,
} from "../src/core/content-engine.js";
import { fitGrokDuration, enforceGrokDuration, spokenSyllables } from "../src/core/grok-timing.js";
import {
  splitPromptIntoTwoScenes, parseStoryBeats, isSingleShotPrompt, SINGLE_SHOT_RULE, PART2_CONTINUITY_NOTE,
  splitPromptIntoThreeScenes, isHandsOnlyCloseupPrompt, SINGLE_SHOT_10_RULES, PART3_CONTINUITY_NOTE, HANDS_ONLY_CHARACTER_10,
  extractVoiceoverPreview, VOICE_PREVIEW_EMPTY,
  computeSceneDurationSeconds, AUTO_SCENE_WARN_SYLLABLES,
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
ok(JSON.parse(read("manifest.json")).version === "3.6.2" && JSON.parse(read("package.json")).version === "3.6.2", "version 3.6.2 (2-scene block)");
ok(spokenSyllables("GD-ST20") === 6, "expanded syllable counting still available");


// ---------------------------------------------------------------------------
// v3.3.0: 3 cảnh × 10s (Hook · Cận SP chỉ tay · CTA)
// ---------------------------------------------------------------------------
{
  const r = splitPromptIntoThreeScenes(kettle);
  ok(r.ok, "3-scene: kettle split ok (" + r.reason + ")");
  ok(Array.isArray(r.scenes) && r.scenes.length === 3 && r.scenes[0] === r.scene1 && r.scenes[2] === r.scene3, "3-scene: scenes array");
  const joined = r.scenes.map((s) => spokenOf(s).join(" ")).join(" ");
  assert.deepEqual(words(joined), words(spokenOf(kettle).join(" ")), "3-scene: 100% of spoken words preserved in order");
  checks += 1;
  ok(r.stats.totalSyllables >= 112, "3-scene: expanded syllable total " + r.stats.totalSyllables);
  ok(r.stats.sceneSyllables.every((n) => n <= 40), "3-scene: balanced near 38 (" + r.stats.sceneSyllables.join("/") + ")");
  ok(Math.max(...r.stats.sceneSyllables) - Math.min(...r.stats.sceneSyllables) <= 3, "3-scene: spread small");
  ok(spokenOf(r.scene1)[0].startsWith("Các bác khoan lướt"), "3-scene: hook starts Cảnh 1");
  ok(spokenOf(r.scene3).join(" ").endsWith("giúp em nha."), "3-scene: CTA ends Cảnh 3");
  r.scenes.forEach((scene, i) => {
    const part = i + 1;
    const label = "3-scene part " + part;
    ok(/^Create a complete 10-second vertical 9:16/m.test(scene), label + ": 10-second objective");
    ok(/^DURATION: 10 seconds$/m.test(scene), label + ": DURATION: 10 seconds");
    const rg = ranges(scene);
    ok(rg.length >= 1 && rg[0][0] === 0 && rg[rg.length - 1][1] === 10, label + ": timestamps span 0–10");
    ok(rg.every(([a, b], k) => b > a && (k === 0 || Math.abs(a - rg[k - 1][1]) < 0.11)), label + ": timestamps continuous");
    ok(scene.includes(SINGLE_SHOT_10_RULES[i]), label + ": part single-shot rule");
    ok(!scene.includes("3 to 4 clean shots") && !/instant cuts/i.test(scene) && !/\bcut to\b/i.test(scene.replace(/"[^"]*"/g, ""))
      && !scene.includes(SINGLE_SHOT_RULE), label + ": no multi-cut / 15s single-shot wording");
    ok(!/\bcrossfade/i.test(scene.replace(/NO ghost crossfades/g, "")), label + ": no crossfade instructions");
    for (const heading of ["PRODUCT REFERENCE", "CHARACTER", "ENVIRONMENT", "AUDIO AND VOICE PERFORMANCE", "ESSENTIAL REQUIREMENTS"]) {
      ok(scene.includes("\n" + heading + "\n"), label + ": keeps " + heading);
    }
    ok(/never levitate/.test(scene) && /Never print, morph, or hallucinate/.test(scene), label + ": keeps physics + anti-morph rules");
    ok(isSingleShotPrompt(scene), label + ": detected as single-shot");
    const sent = enforceGrokDuration(applyVideoQualityRules(ensureOnCameraCharacter(scene)), { preset: 30 });
    ok(/Create a complete 10-second/.test(sent) && !/Create a complete (?:30|26|15)-second/.test(sent), label + ": send keeps 10s");
    ok(!sent.includes("3 to 4 clean shots") && !sent.includes(SINGLE_SHOT_RULE), label + ": send adds no multi-shot / 15s rule");
    ok(sent.includes(SINGLE_SHOT_10_RULES[i]), label + ": send keeps part rule");
    ok(applyVideoQualityRules(sent) === sent, label + ": pre-send rules idempotent");
    ok(fitGrokDuration(scene.replace("10-second", "26-second"), { preset: 30 }) === scene.replace("10-second", "26-second"),
      label + ": fitGrokDuration never stretches a 10s part");
  });
  // Roles
  ok(/Part 1 of 3 — Hook & Introduction/.test(r.scene1) && /presenter beside the product resting steadily/.test(r.scene1), "Cảnh 1: hook + presenter medium shot");
  ok(/NO disembodied hands, NO close-up insert transitions, NO ghost crossfades/.test(r.scene1), "Cảnh 1: anti-glitch rules");
  ok(/\nCHARACTER\n\nHands-only product demonstration\. No face, no head, and no presenter body on camera\. Natural voice-over only\./.test(r.scene2),
    "Cảnh 2: CHARACTER replaced with hands-only directive");
  ok(!/^Dialogue:/m.test(r.scene2) && /^Voiceover:/m.test(r.scene2), "Cảnh 2: all lines are voice-over");
  ok(!/Show the presenter \(matching/.test(r.scene2) && !/forced close-up talking-head/.test(r.scene2), "Cảnh 2: no presenter-on-camera rules");
  {
    const sent2 = applyVideoQualityRules(r.scene2);
    ok(!/Show the presenter \(matching/.test(sent2) && !/forced close-up talking-head/.test(sent2), "Cảnh 2: send does not re-add presenter rules");
  }
  ok(/NO presenter face or head on camera/.test(r.scene2) && /NEVER invent extra windows, measurement markings, or garbled stickers/.test(r.scene2),
    "Cảnh 2: no face + no invented markings");
  ok(isHandsOnlyCloseupPrompt(r.scene2) && !isHandsOnlyCloseupPrompt(r.scene1) && !isHandsOnlyCloseupPrompt(r.scene3), "Cảnh 2: hands-only detection");
  ok(r.scene3.includes(PART3_CONTINUITY_NOTE), "Cảnh 3: continuity note");
  ok(/NEVER point an extended index finger directly at the product or camera/.test(r.scene3) && /no freeze at 0:09–0:10/.test(r.scene3),
    "Cảnh 3: no-pointing + no-freeze");
  assert.deepEqual(r.sceneMeta.map((m) => m.includeCharacterPhotos), [true, false, true], "sceneMeta includeCharacterPhotos");
  checks += 1;
  ok(HANDS_ONLY_CHARACTER_10.startsWith("Hands-only product demonstration"), "hands-only directive constant");

  // Balanced shorter script uses whole beats or clauses without losing words.
  const rs = splitPromptIntoThreeScenes(kettlePrompt(shortLines, [0, 6, 12, 17, 24, 30]));
  ok(rs.ok, "3-scene: balanced script ok");
  assert.deepEqual(words(rs.scenes.map((s) => spokenOf(s).join(" ")).join(" ")), words(shortLines.join(" ")), "3-scene balanced: words preserved");
  checks += 1;
  ok(splitPromptIntoThreeScenes("").ok === false && splitPromptIntoThreeScenes("VIDEO OBJECTIVE\n\nHi").reason === "no_video_story", "3-scene: failure cases");
  ok(splitPromptIntoThreeScenes(kettle).scene2 === r.scene2, "3-scene: deterministic");

  // Backwards compatibility of 2-scene mode.
  const two = splitPromptIntoTwoScenes(kettle);
  ok(two.ok && two.scene1 === kr.scene1 && two.scene2 === kr.scene2, "2-scene mode unchanged");

  // Wiring.
  const grok = read("src/background/grok.js");
  ok(/msg\.skipCharacterPhotos === true \|\| msg\.includeCharacterPhotos === false/.test(grok), "grok.js honours skipCharacterPhotos / includeCharacterPhotos:false");
  ok(/isHandsOnlyCloseupPrompt\(promptText\)/.test(grok), "grok.js skips character photos for the hands-only close-up prompt");
  ok(/characterDataUrls = faceless \|\| skipCharacterPhotos \? \[\]/.test(grok), "grok.js attaches no character photos when skipped");
  ok(/attachCharacter = !skipCharacterPhotos &&/.test(grok), "grok.js never requires a character photo for Scene 2");
  const video = read("src/panel/video.js");
  ok(/sceneDuration: sceneSecs/.test(video) && /skipCharacterPhotos: !includeCharacterPhotos/.test(video), "video panel sends sceneDuration 10 + skipCharacterPhotos");
  const html = read("src/sidepanel.html");
  ok(html.includes('<option value="30-split3">30 giây — Tách 3 cảnh × 10s (Bán hàng tốt nhất)</option>'), "duration option 30-split3 present");
  ok(html.indexOf('value="30-split3"') < html.indexOf('<option value="30">'), "30-split3 listed as top recommended option");
  ok(html.includes('<option value="30-split">') && html.includes('<option value="30">30 giây</option>') && html.includes('<option value="15">'), "existing duration options intact");
  for (const id of ["split-scenes-title", "split-scene1-title", "split-scene2-title", "split-scene3-card", "split-scene3-title", "split-scene3-badge",
    "textarea-scene3", "btn-copy-scene3", "grok-split3-send-bar", "grok-split3-send-note",
    "btn-send-grok-scene1-10s", "btn-send-grok-scene2-10s", "btn-send-grok-scene3-10s"]) {
    ok(html.includes('id="' + id + '"'), "HTML has #" + id);
  }
  ok(html.includes("Gửi Cảnh 1 (10s · Hook) → Grok") && html.includes("Gửi Cảnh 2 (10s · Cận SP) → Grok") && html.includes("Gửi Cảnh 3 (10s · CTA) → Grok"),
    "10s send buttons labelled");
  ok(read("src/panel/prompt.js").includes("splitPromptIntoThreeScenes"), "prompt panel renders 3-scene split");
  ok(html.includes('value="gpt-6.2-sol"') && html.includes('value="gpt-6.2-astra"'), "gpt-6.2 model options kept");
  ok(JSON.parse(read("manifest.json")).version === "3.6.2" && JSON.parse(read("package.json")).version === "3.6.2", "version 3.6.2 (3-scene block)");
}


// ---------------------------------------------------------------------------
// v3.3.1: Vietnamese voiceover preview ("Lời thoại tiếng Việt — Check nhanh")
// ---------------------------------------------------------------------------
{
  const words = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}\s,]/gu, " ").split(/\s+/).filter(Boolean);
  const original = words(kettleLines.join(" "));
  const p3 = extractVoiceoverPreview(kettle, "30-split3");
  ok(!p3.empty && p3.blocks.length === 3, "preview 30-split3: 3 blocks");
  assert.deepEqual(p3.blocks.map((b) => b.title), ["Cảnh 1 · 10s · Mở hook", "Cảnh 2 · 10s · Cận SP", "Cảnh 3 · 10s · Chốt CTA"], "preview 30-split3 titles");
  checks += 1;
  assert.deepEqual(words(p3.blocks.flatMap((b) => b.lines.map((l) => l.text)).join(" ")), original, "preview 30-split3: exact spoken words in order");
  checks += 1;
  ok(p3.blocks.every((b) => b.warnAt === 38) && p3.blocks[0].over === (p3.blocks[0].syllables > 38), "preview 30-split3: amber threshold 38");
  ok(p3.totalSyllables >= 112 && p3.target === 30 && p3.overBudget, "preview: kettle 115 syllables flagged over 30s budget");
  ok(p3.estimatedSeconds > 30 && p3.estimatedSeconds < 36, "preview: estimated seconds " + p3.estimatedSeconds);

  const p2 = extractVoiceoverPreview(kettle, "30-split");
  ok(p2.blocks.length === 2, "preview 30-split: 2 blocks");
  assert.deepEqual(p2.blocks.map((b) => b.title), ["Cảnh 1 · 15s", "Cảnh 2 · 15s"], "preview 30-split titles");
  checks += 1;
  assert.deepEqual(words(p2.blocks.flatMap((b) => b.lines.map((l) => l.text)).join(" ")), original, "preview 30-split: exact spoken words in order");
  checks += 1;
  ok(p2.blocks.every((b) => b.warnAt === 58) && p2.blocks[1].over, "preview 30-split: amber threshold 58 (kettle Cảnh 2 = 64)");

  for (const mode of ["30", "15"]) {
    const pv = extractVoiceoverPreview(kettle, mode);
    ok(pv.blocks.length === 1 && pv.blocks[0].lines.length === 5, "preview " + mode + ": one full block with beat timestamps");
    ok(pv.blocks[0].lines[0].time === "0–5.9s" && pv.blocks[0].lines[4].time === "22.3–26s", "preview " + mode + ": timestamps formatted");
    assert.deepEqual(words(pv.fullText), original, "preview " + mode + ": full spoken text");
    checks += 1;
    ok(pv.target === (mode === "15" ? 15 : 30), "preview " + mode + ": target");
  }
  const short = extractVoiceoverPreview(kettlePrompt(shortLines, [0, 6, 12, 17, 24, 30]), "30");
  ok(!short.overBudget, "preview: well-paced short script within 30s budget (" + short.totalSyllables + " syl, ~" + short.estimatedSeconds + "s)");
  const empty = extractVoiceoverPreview("", "30-split3");
  ok(empty.empty && empty.placeholder === VOICE_PREVIEW_EMPTY && empty.blocks.length === 0, "preview: empty prompt placeholder");
  ok(extractVoiceoverPreview(kettle, "weird").mode === "30", "preview: unknown mode falls back to 30");

  const html = read("src/sidepanel.html");
  for (const id of ["voice-preview-box", "voice-preview-badge", "btn-copy-voiceover", "voice-preview-body", "voice-preview-empty"]) {
    ok(html.split('id="' + id + '"').length === 2, "HTML has exactly one #" + id);
  }
  ok(html.indexOf('id="voice-preview-box"') < html.indexOf('id="textarea-master-prompt"'), "voice preview sits above the Master Prompt textarea");
  ok(html.includes("Lời thoại tiếng Việt") && html.includes("Sao chép thoại") && html.includes("Chưa có lời thoại — bấm Tạo Prompt ở trên để xem."), "voice preview labels");
  const pj = read("src/panel/prompt.js");
  ok(pj.includes("extractVoiceoverPreview") && pj.includes("refreshVoiceoverPreview()"), "prompt panel renders voice preview");
  ok(/\.voice-preview\b/.test(read("src/sidepanel.css")), "voice preview styled");
  ok(JSON.parse(read("manifest.json")).version === "3.6.2", "version 3.6.2");
}


// ---------------------------------------------------------------------------
// v3.5.0: auto duration per scene + 2-tier Prompt tab
// ---------------------------------------------------------------------------
{
  assert.equal(AUTO_SCENE_WARN_SYLLABLES, 48, "auto warn threshold 48");
  checks += 1;
  const table = [[0, 6], [5, 6], [16, 6], [17, 7], [30, 10], [32, 11], [36, 12], [48, 15], [60, 15]];
  for (const [syl, sec] of table) assert.equal(computeSceneDurationSeconds(syl), sec, "computeSceneDurationSeconds(" + syl + ")");
  checks += table.length;

  const fixed = splitPromptIntoThreeScenes(kettle);
  ok(fixed.stats.sceneDurations.join(",") === "10,10,10", "fixed 3-scene mode still 10s each");
  const a = splitPromptIntoThreeScenes(kettle, { autoDuration: true });
  ok(a.ok, "auto split ok");
  const words = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}\s,]/gu, " ").split(/\s+/).filter(Boolean);
  assert.deepEqual(words(a.scenes.map((s) => spokenOf(s).join(" ")).join(" ")), words(kettleLines.join(" ")), "auto: words preserved in order");
  checks += 1;
  a.stats.sceneSyllables.forEach((syl, i) => {
    const d = a.stats.sceneDurations[i];
    assert.equal(d, computeSceneDurationSeconds(syl), "auto: scene " + (i + 1) + " duration from its syllables");
    ok(d >= 6 && d <= 15, "auto: scene duration within 6–15s");
    const scene = a.scenes[i];
    ok(scene.includes("DURATION: " + d + " seconds"), "auto: DURATION: " + d + " seconds");
    ok(scene.includes("SINGLE CONTINUOUS " + d + "-SECOND SHOT (Part " + (i + 1) + " of 3"), "auto: single-shot rule with " + d + "s");
    ok(new RegExp("^Create a complete " + d + "-second vertical 9:16", "m").test(scene), "auto: objective " + d + "s");
    const rg = ranges(scene);
    ok(rg.length >= 1 && rg[0][0] === 0 && rg[rg.length - 1][1] === d, "auto: timestamps span 0–" + d);
    ok(!scene.includes("3 to 4 clean shots") && !scene.includes(SINGLE_SHOT_RULE), "auto: no multi-shot / 15s rule");
    const sent = enforceGrokDuration(applyVideoQualityRules(ensureOnCameraCharacter(scene)), { preset: 30 });
    ok(sent === scene, "auto: Grok send preserves dynamic " + d + "s scene unchanged");
    ok(a.sceneMeta[i].durationSec === d, "auto: sceneMeta durationSec");
  });
  checks += 1;
  assert.equal(a.stats.totalDurationSec, a.stats.sceneDurations.reduce((x, y) => x + y, 0), "auto: total duration");
  checks += 1;
  assert.deepEqual(a.sceneMeta.map((m) => m.includeCharacterPhotos), [true, false, true], "auto: scene 2 hands-only photos flag");
  checks += 1;
  ok(isHandsOnlyCloseupPrompt(a.scene2) && /Hands-only product demonstration/.test(a.scene2), "auto: scene 2 hands-only");
  ok(a.scene3.includes(PART3_CONTINUITY_NOTE) && /NEVER point an extended index finger/.test(a.scene3), "auto: scene 3 continuity + no pointing");

  const pv = extractVoiceoverPreview(kettle, "auto-split3");
  ok(pv.mode === "auto-split3" && pv.blocks.length === 3 && pv.auto, "preview auto-split3");
  assert.deepEqual(pv.auto.sceneDurations, a.stats.sceneDurations, "preview auto durations match split");
  checks += 1;
  pv.blocks.forEach((b, i) => ok(b.title.includes(" · " + a.stats.sceneDurations[i] + "s · ") && b.warnAt === 48, "preview auto block " + (i + 1) + " title shows computed seconds"));
  ok(pv.blocks[0].title === "Cảnh 1 · " + a.stats.sceneDurations[0] + "s · Mở hook", "preview auto Cảnh 1 title");

  const html = read("src/sidepanel.html");
  ok(html.includes('<option value="auto-split3">Tự tính giây theo thoại — 3 cảnh (Khuyên dùng)</option>'), "auto-split3 option");
  ok(html.indexOf('value="auto-split3"') < html.indexOf('value="30-split3"'), "auto-split3 is the top option");
  for (const v of ["30-split3", "30-split", "30", "15"]) ok(html.includes('<option value="' + v + '"'), "existing option " + v + " kept");
  ok(/<details id="details-technical-prompt"[^>]*>/.test(html) && !/<details id="details-technical-prompt"[^>]*\sopen[\s>]/.test(html), "technical drawer collapsed by default");
  const drawerStart = html.indexOf('id="details-technical-prompt"');
  const drawerEnd = html.indexOf("</details>\n\n        <div class=\"card prompt-finish-card\"", drawerStart);
  ok(html.indexOf('id="voice-preview-box"') < drawerStart, "voiceover card above technical drawer");
  ok(drawerStart < html.indexOf('id="textarea-master-prompt"'), "master prompt inside technical drawer");
  ok(drawerStart < html.indexOf('id="split-scenes-box"'), "per-scene prompts inside technical drawer");
  ok(html.includes("Xem / chỉnh prompt kỹ thuật (Tiếng Anh &amp; từng cảnh)"), "drawer title");
  ok(html.includes('id="details-prompt-advanced"'), "advanced options collapsed group");
  ok(JSON.parse(read("manifest.json")).version === "3.6.2", "version 3.6.2");
}

console.log("Split scenes and voiceover preview OK: " + checks + " checks");
