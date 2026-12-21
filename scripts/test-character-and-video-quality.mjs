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
ok((promptPanel.match(/character: promptCharacterPayload\(\)/g) || []).length === 2, "panel sends character for GENERATE_PACK and PREPARE_GPT_WEB");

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
ok(withCharPrompt.includes(PRESENTER_PRESENCE_RULE), "presenter presence rule");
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
ok(renderMasterPrompt(hands).includes(HANDS_PRESENCE_RULE), "hands format gets hands presence rule");

const draft = buildLocalDraft({ product, character: v3Character, config: { duration: 30, format: "auto" }, template: {} });
ok(draft.format === "hybrid", "local draft with v3 character is hybrid");

// 4. Quality rules in generated V7 prompts.
for (const p of [withCharPrompt, noCharPrompt]) {
  ok(p.includes(MULTI_SHOT_RULE), "multi-shot rule");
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
ok(repaired.includes("The presenter speaks beside the product."), "presenter placed beside product");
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

console.log("Character photos, presenter prompts, Grok repair and video-quality rules OK:", checks, "checks");
