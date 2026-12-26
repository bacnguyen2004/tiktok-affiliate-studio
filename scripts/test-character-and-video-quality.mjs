// v3.1.3 regression: character photos (images / referenceImages), presenter prompts, Grok pre-send repair, video-quality rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractCharacterPhotos, normalizeCharacterRecord } from "../src/core/character-photos.js";
import {
  assembleLocalPack, renderMasterPrompt, ensureOnCameraCharacter, applyVideoQualityRules,
} from "../src/core/content-engine.js";
import { universalSections } from "../src/core/universal.js";
import { buildLocalDraft } from "../src/core/prompt-engine.js";
import { readTimelineSpeech } from "../src/core/sales-voice.js";
import {
  PRESENTER_PRESENCE_RULE, HANDS_PRESENCE_RULE, MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE,
} from "../src/core/video-quality.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const A = "data:image/png;base64,AAAA";
const B = "data:image/jpeg;base64,BBBB";
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

// 1. Shared helper reads both fields, strings and { dataUrl }, deduplicated.
assert.deepEqual(extractCharacterPhotos({ images: [A] }), [A]);
assert.deepEqual(extractCharacterPhotos({ referenceImages: [B] }), [B]);
assert.deepEqual(extractCharacterPhotos({ referenceImages: [{ dataUrl: B }] }), [B]);
assert.deepEqual(extractCharacterPhotos({ images: [A], referenceImages: [A, B] }), [A, B]);
assert.deepEqual(extractCharacterPhotos({ images: ["https://x/y.jpg", null] }), []);
assert.deepEqual(extractCharacterPhotos(null), []);
checks += 6;
assert.deepEqual(normalizeCharacterRecord({ id: "c", images: [A] }).referenceImages, [A]);
assert.deepEqual(normalizeCharacterRecord({ id: "c", referenceImages: [{ dataUrl: B }] }).images, [B]);
checks += 2;

for (const file of ["src/background.js", "src/background/grok.js", "src/core/prompt-engine.js", "src/core/chatgpt-manual.js",
  "src/panel/state.js", "src/panel/video.js", "src/panel/images.js"]) {
  ok(read(file).includes("extractCharacterPhotos"), file + " uses extractCharacterPhotos");
}
ok(read("src/storage/indexed-db.js").includes("normalizeCharacterRecord(character)"), "putCharacter mirrors photo fields");
ok(/referenceImages: editingCharPhotos/.test(read("src/panel/images.js")), "panel saves both photo fields");
ok(!/character\?\.referenceImages/.test(read("src/background.js") + read("src/background/grok.js")), "no referenceImages-only reads in background");

// 2. Assigned character loaded automatically in API generation.
const bg = read("src/background.js");
ok(/if \(!characterSource && !project\.characterDisabled && !faceless\) \{\s*characterSource = await projectCharacter\(project\);/.test(bg),
  "generationContext falls back to projectCharacter");
const promptPanel = read("src/panel/prompt.js");
ok((promptPanel.match(/character: (?:person|characterPayload\(\))/g) || []).length >= 2, "panel sends character for GENERATE_PACK and PREPARE_GPT_WEB");

const v3Character = { id: "min", name: "Min", images: [A], isDefault: true };
ok(extractCharacterPhotos(v3Character).length === 1, "v3 character with images yields photos for Grok attachment");
ok(/const storedCharacterUrls = characterPhotos\(character\)\.slice\(0, 4\);/.test(read("src/background/grok.js"))
  && /const characterPhotos = extractCharacterPhotos;/.test(read("src/background/grok.js")), "Grok send reads stored character via shared helper");

// 3. Presenter prompt when a character is assigned; product-only when none.
const lines = [
  "Các bác tìm ấm đun nước dung tích lớn thì xem mẫu này nha.",
  "Đây là ấm siêu tốc hai lít rưỡi.",
  "Ấm có đế điện rời, nhấc ra đặt vào lại dễ lắm.",
  "Các bác cần ấm cho cả nhà thì bấm giỏ hàng nha.",
];
const cuts = [0, 5, 11, 17, 24];
const scenes = lines.map((dialogue, i) => ({ dialogue, start: cuts[i], end: cuts[i + 1] }));
const sceneGoals = lines.map((l, i) => ({ phrase: l.split(" ").slice(0, 3).join(" "), spoken: i === 1 ? "voiceover" : "dialogue", visual: "The kettle stands on the counter view " + i + "." }));
const narration = () => ({ duration: 24, durationSec: 24, scenes: structuredClone(scenes), sceneGoals: structuredClone(sceneGoals) });
const product = { title: "Ấm siêu tốc 2.5L" };

const withChar = assembleLocalPack(narration(), { product, character: { name: "Min", images: extractCharacterPhotos(v3Character) }, settings: { format: "auto" } });
const withCharPrompt = renderMasterPrompt(withChar);
assert.equal(withChar.format, "hybrid");
assert.equal(withChar.usesPresenter, true);
ok(!withCharPrompt.includes("No person and no hands"), "assigned character -> no 'No person and no hands'");
ok(withCharPrompt.includes("Keep the same face"), "assigned character -> presenter identity");
ok(withCharPrompt.includes("Do not copy the clothing from the character photo"), "assigned character -> outfit not copied from photo");
ok(!withCharPrompt.includes(PRESENTER_PRESENCE_RULE) && withCharPrompt.includes("appear naturally"), "presenter timing follows the story");
ok(withChar.scenes.some((s) => s.spoken === "dialogue"), "presenter speaks on camera");

const legacyChar = assembleLocalPack(narration(), { product, character: { name: "Min", referenceImages: [A] }, settings: { format: "hybrid" } });
assert.equal(legacyChar.format, "hybrid");
checks += 1;

const noChar = assembleLocalPack(narration(), { product, character: null, settings: { format: "auto" } });
const noCharPrompt = renderMasterPrompt(noChar);
ok(noCharPrompt.includes("No person and no hands. Voice-over only."), "no character keeps product-only wording");
ok(!noCharPrompt.includes(PRESENTER_PRESENCE_RULE) && !noCharPrompt.includes(HANDS_PRESENCE_RULE), "product-only has no presence rule");
ok(!/\bfalse\b/.test(noCharPrompt), "no literal false");

const hands = assembleLocalPack(narration(), { product, character: null, settings: { format: "hands" } });
ok(renderMasterPrompt(hands).includes("Hands may enter") && !renderMasterPrompt(hands).includes(HANDS_PRESENCE_RULE), "hands are optional within the hands-only format");

const draft = buildLocalDraft({ product, character: v3Character, config: { duration: 30, format: "auto" }, template: {} });
ok(draft.format === "hybrid", "local draft with v3 character is hybrid");

// 4. Quality rules in generated V7 prompts.
for (const p of [withCharPrompt, noCharPrompt]) {
  ok(p.includes("Choose the shots freely.") && !p.includes(MULTI_SHOT_RULE), "creative shot choice");
  ok(p.includes(PHYSICS_NO_SELF_MOVE_RULE), "physics rule");
  ok(p.includes(NO_TEXT_MORPH_RULE), "no text morph rule");
  ok(!/Use a single view/.test(p), "no ambiguous 'single view'");
  ok(!/Hard cut/.test(p), "no 'Hard cut' literal");
  assert.equal(universalSections(p)?.length, 9);
  assert.deepEqual(readTimelineSpeech(p), lines);
  checks += 2;
}

// 5. Pre-send repair when a character photo is attached (API and ChatGPT Web drafts).
const grok = read("src/background/grok.js");
ok(/if \(characterDataUrls\.length\) promptText = ensureOnCameraCharacter\(promptText\);/.test(grok), "repair runs for web drafts too");
ok(grok.includes("promptText = applyVideoQualityRules(promptText);"), "quality rules appended before Grok send");

for (const source of [noCharPrompt, renderMasterPrompt(hands)]) {
  const fixed = ensureOnCameraCharacter(source);
  ok(fixed !== source, "faceless prompt repaired");
  ok(!/No person and no hands|Hands-only UGC|No face/i.test(fixed), "faceless wording removed");
  ok(/uploaded character reference/.test(fixed), "presenter identity added");
}
const repaired = ensureOnCameraCharacter(noCharPrompt);
assert.equal(universalSections(repaired)?.length, 9, "repaired prompt keeps 9 headings");
assert.deepEqual(readTimelineSpeech(repaired), lines, "repair keeps speech");
ok(/^Dialogue:/m.test(repaired), "opening/closing become Dialogue");
ok(repaired.includes("The presenter holds and presents the product."), "presenter holds and presents the product");
checks += 2;
assert.equal(ensureOnCameraCharacter(withCharPrompt), withCharPrompt, "presenter prompt untouched");
checks += 1;

const v6 = "### 2. CHARACTER LOCK\nNo on-camera presenter. Do not generate a spokesperson face.\n\n### 3. ENVIRONMENT\nKitchen\n\nUse voice-over only. No lip synchronization.";
ok(/Min/.test(ensureOnCameraCharacter(v6)), "V6 character lock repaired");

const webDraft = "VIDEO OBJECTIVE\n\nCreate a complete 24-second vertical 9:16 Vietnamese TikTok Shop affiliate video.\n\nCHARACTER\n\nHands-only UGC. No face. Voice-over only.\n\nENVIRONMENT\n\nKitchen";
const q1 = applyVideoQualityRules(ensureOnCameraCharacter(webDraft));
ok(!/Hands-only/.test(q1) && q1.includes(MULTI_SHOT_RULE) && q1.includes(PHYSICS_NO_SELF_MOVE_RULE) && q1.includes(NO_TEXT_MORPH_RULE) && q1.includes(PRESENTER_PRESENCE_RULE), "web draft repaired and gets quality rules");
assert.equal(applyVideoQualityRules(q1), q1, "quality rules idempotent");
const qProduct = applyVideoQualityRules(noCharPrompt);
ok(!qProduct.includes(PRESENTER_PRESENCE_RULE), "explicit product-only without character keeps no presenter");
checks += 2;

// ---- v3.1.4 Grok stability rules ----
import {
  LEGACY_MULTI_SHOT_RULE_V313, SILENT_PRESENTER_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE,
} from "../src/core/video-quality.js";
{
  ok(/3 to 4 clean shots/.test(MULTI_SHOT_RULE) && !/4 to 7/.test(MULTI_SHOT_RULE), "3–4 clean shots (not 7)");
  ok(/clean instant cuts only/.test(MULTI_SHOT_RULE) && /NEVER use crossfades, dissolves, fades, ghost overlays, or double-exposure transitions/.test(MULTI_SHOT_RULE), "instant cuts, no crossfade/ghosting");
  ok(/exact same room, lighting, presenter face and outfit, and exact product model/.test(MULTI_SHOT_RULE), "locked room/presenter/product");
  for (const p of [withCharPrompt, noCharPrompt, renderMasterPrompt(hands)]) {
    for (const rule of [MULTI_SHOT_RULE, CONTINUOUS_MOTION_RULE, SILENT_PRESENTER_RULE]) ok(!p.includes(rule), "creative prompts omit compulsory choreography");
    ok(p.includes(NO_MICRO_DETAIL_RULE) && (p === noCharPrompt || p.includes(RELAXED_HANDS_RULE)), "preserve physical stability");
    ok(!p.includes(LEGACY_MULTI_SHOT_RULE_V313) && !/Hard cut/.test(p), "no legacy 4–7 wording / no Hard cut");
    assert.equal(universalSections(p)?.length, 9);
    assert.deepEqual(readTimelineSpeech(p), lines);
    checks += 2;
  }
  ok(withCharPrompt.includes("lip sync only when her mouth is visible"), "lip sync only for visible speech");
  ok(/presenter/.test(withCharPrompt) && /Dialogue/.test(withCharPrompt), "presenter/Dialogue kept");
  ok(/NEVER point with an extended index finger/.test(RELAXED_HANDS_RULE), "no pointing finger");
  ok(/tiny measurement scales, water-level numbers, or loose dangling power cords/.test(NO_MICRO_DETAIL_RULE), "no micro-numbers/cords");
  ok(/never freeze/.test(CONTINUOUS_MOTION_RULE), "continuous motion to final frame");

  const q = applyVideoQualityRules(withCharPrompt);
  assert.equal(q, withCharPrompt, "send preserves the creative prompt verbatim");
  assert.equal(applyVideoQualityRules(q), q, "idempotent");
  checks += 1;

  // Old v3.1.3 prompt saved with the 4–7 shot rule gets upgraded in place.
  const legacy = renderMasterPrompt({ ...withChar, creativeFreedom: false }).replace(MULTI_SHOT_RULE, LEGACY_MULTI_SHOT_RULE_V313)
    .replace(RELAXED_HANDS_RULE + "\n", "").replace(NO_MICRO_DETAIL_RULE + "\n", "").replace(CONTINUOUS_MOTION_RULE + "\n", "")
    .replace(SILENT_PRESENTER_RULE + "\n", "");
  const upgraded = applyVideoQualityRules(legacy);
  ok(!upgraded.includes(LEGACY_MULTI_SHOT_RULE_V313) && upgraded.includes(MULTI_SHOT_RULE), "legacy 4–7 rule replaced");
  for (const rule of [SILENT_PRESENTER_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE]) ok(upgraded.includes(rule), "legacy prompt gains v3.1.4 rule");
  assert.deepEqual(readTimelineSpeech(upgraded), lines, "upgrade keeps speech");
  checks += 1;

  // Web draft (hands wording) repaired to presenter gets the silent-presenter rule too.
  const web2 = applyVideoQualityRules(ensureOnCameraCharacter(webDraft));
  for (const rule of [MULTI_SHOT_RULE, SILENT_PRESENTER_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE]) ok(web2.includes(rule), "web draft gets v3.1.4 rule");

  const draft2 = buildLocalDraft({ product, character: v3Character, config: { duration: 30, format: "auto" }, template: {} });
  ok(draft2.masterPrompt.includes("Choose the shots freely.") && !draft2.masterPrompt.includes(MULTI_SHOT_RULE), "local draft gives Grok creative freedom");
  for (const rule of [RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE]) ok(draft2.masterPrompt.includes(rule), "local draft preserves stability");

  const html = read("src/sidepanel.html");
  ok(!/<option value="15">/.test(html) && !/id="select-duration"/.test(html), "v3.7.0: duration selector removed (GPT Director picks duration)");
  ok(!/<option value="30">30 giây<\/option>/.test(html), "v3.7.0: 30s option removed");
}

// ---- v3.1.5 Grok speaking pace & duration fit ----
import { spokenSyllables, grokSpeechSeconds, fitGrokDuration } from "../src/core/grok-timing.js";
import { grokPaceGuide, writerInstructions } from "../src/core/sales-voice.js";
{
  const Q = (s) => '"' + s + '"';
  assert.equal(spokenSyllables("GD-ST20"), 6);
  assert.equal(spokenSyllables("1500W"), 5);
  assert.equal(spokenSyllables("2,5"), 3);
  ok(spokenSyllables("350ml") >= 6, "ml expanded");
  assert.equal(spokenSyllables("chiếc ấm này"), 3);
  checks += 5;

  const kettleLines = [
    "Các bác khoan lướt nhé, nhà nào hay cần nước nóng để pha trà, cà phê hay nấu mì thì xem em này đã.",
    "Nguyên chiếc ấm GD-ST20 dung tích 2,5 lít, một lần đun đủ dùng cho cả nhà hoặc góc làm việc,",
    "mà công suất 1500W nên lên nước khá nhanh, đỡ phải chờ lâu.",
    "Ấm có đèn báo hoạt động nhìn rất dễ, với lại thiết kế đế điện rời nên đặt gọn, dùng hằng ngày ở gia đình, văn phòng hay phòng trọ đều tiện.",
    "Cho nên là các bác bấm ngay vào giỏ hàng góc trái giúp em nha.",
  ];
  const kettleText = kettleLines.join(" ");
  ok(spokenSyllables(kettleText) >= 112, "kettle script ~114 spoken syllables, got " + spokenSyllables(kettleText));
  ok(grokSpeechSeconds(kettleText) >= 30, "Grok needs >= 30s incl. buffer, got " + grokSpeechSeconds(kettleText));

  const beats = [["0–5.9", "Opening", "Dialogue"], ["5.9–11.3", "Product detail 1", "Dialogue"], ["11.3–14.5", "Product detail 2", "Voiceover"],
    ["14.5–22.3", "Product detail 3", "Voiceover"], ["22.3–26", "Closing", "Dialogue"]];
  const kettlePrompt = ["VIDEO OBJECTIVE", "",
    "Create a complete 26-second vertical 9:16 Vietnamese TikTok Shop affiliate video in a single generation. Show the kettle.", "",
    "VIDEO STORY", "",
    ...beats.flatMap(([range, beat, label], i) => [range + " seconds — " + beat, "", label + ":", "", Q(kettleLines[i]), ""]),
    "CAMERA AND VISUAL STYLE", "", "Choose natural framing."].join("\n");
  const fitted = fitGrokDuration(kettlePrompt, { preset: 30 });
  ok(fitted.includes("Create a complete 30-second vertical 9:16"), "kettle prompt stretched to 30s, not 26s");
  ok(!fitted.includes("26-second") && fitted.includes("\n25.7–30 seconds — Closing"), "closing CTA gets 25.7–30s");
  ok(fitted.includes("\n0–6.8 seconds — Opening"), "timestamps rescaled proportionally");
  assert.deepEqual(readTimelineSpeech(fitted), kettleLines, "fit keeps speech");
  assert.equal(fitGrokDuration(fitted, { preset: 30 }), fitted, "fit idempotent");
  assert.equal(fitGrokDuration(kettlePrompt, { preset: 15 }), kettlePrompt, "15s preset untouched");
  checks += 3;

  const shortPrompt = "VIDEO OBJECTIVE\n\nCreate a complete 19-second vertical 9:16 Vietnamese TikTok Shop affiliate video.\n\nVIDEO STORY\n\n0–19 seconds — Opening\n\nVoiceover:\n\n" + Q("Ấm này nhỏ gọn, để góc bếp rất tiện nha.");
  assert.equal(fitGrokDuration(shortPrompt, { preset: 30 }), shortPrompt, "short script not stretched");
  checks += 1;
  ok(!read("src/background/grok.js").includes("fitGrokDuration"), "Grok send keeps the duration written in the prompt");

  for (const d of [15, 30]) {
    const guide = writerInstructions(d);
    ok(guide.includes(grokPaceGuide(d)), "writer instructions include Grok pace guide");
    ok(/Không đọc mã model chữ-số/.test(guide), "avoid reading model codes");
  }
  ok(/90–105 tiếng/.test(grokPaceGuide(30)) && /58–65 tiếng/.test(grokPaceGuide(15)), "Grok-safe length targets");
}

console.log("Character photos, presenter prompts, Grok repair and video-quality rules OK:", checks, "checks");
