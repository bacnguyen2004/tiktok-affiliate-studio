import assert from "node:assert/strict";
import { applyVideoQualityRules, buildNarrationRequest, assembleLocalPack, renderMasterPrompt } from "../src/core/content-engine.js";
import { grokReferenceImages } from "../src/core/image-filter.js";
import { PHOTO_REFERENCE_RULE, PRODUCT_BRIEF_RULE, PRODUCT_LOCK_RULES, PRODUCT_UNIT_LOCK_RULE, LEGACY_PRODUCT_UNIT_LOCK_RULE, LEGACY_PRODUCT_UNIT_LOCK_RULE_V388, PRODUCT_VIEW, protectProductViews } from "../src/core/video-quality.js";
import { buildCompactGrokScenePrompt } from "../src/core/director-scenes.js";
import { splitPromptIntoTwoScenes, splitPromptIntoThreeScenes } from "../src/core/split-scenes.js";
import { validateWebReply } from "../src/core/web-flow.js";
import { readTimelineSpeech } from "../src/core/sales-voice.js";
import { buildGptProjectPayload } from "../src/core/gpt-web.js";

const urls = ["poster.jpg", "oblique.jpg", "other-variant.jpg", "front.jpg"];
const project = {
  productId: "a", selectedImages: urls,
  prompts: { localDraft: { source: "gpt_writer_local_prompt" },
    pack: { boundProductId: "a", referenceSource: [...urls], direction: { referencePhotos: [4, 2] } } },
};
assert.deepEqual(grokReferenceImages(project), [urls[3], urls[1]]);
assert.deepEqual(grokReferenceImages({ ...project, productId: "b" }), urls);
assert.deepEqual(grokReferenceImages(project, urls.slice().reverse()), urls.slice().reverse());
project.prompts.pack.direction.skipPhotos = [1];
assert.deepEqual(grokReferenceImages(project), [urls[3], urls[1]]);
project.prompts.pack.direction.skipPhotos = [1, 4];
assert.deepEqual(grokReferenceImages(project), [urls[3], urls[1]]);
project.prompts.pack.direction.skipPhotos = [1, 2, 3, 4];
assert.deepEqual(grokReferenceImages(project), [urls[3], urls[1]]);
delete project.prompts.pack.direction.skipPhotos;
for (const bad of [[], null, [-1], [0], [2, 8], [1.5], ["1"], [1, 2, 3, 4]]) {
  project.prompts.pack.direction.referencePhotos = bad;
  assert.deepEqual(grokReferenceImages(project), urls);
}
project.prompts.pack.direction.referencePhotos = [1];
assert.deepEqual(grokReferenceImages(project), [urls[0]]);
project.prompts.localDraft.source = "chatgpt_web";
assert.deepEqual(grokReferenceImages(project), urls);
const many = ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg", "f.jpg", "g.jpg", "h.jpg"];
assert.deepEqual(grokReferenceImages({ selectedImages: many }), many);
project.prompts.localDraft.source = "gpt_writer_local_prompt";
project.selectedImages = many;
project.prompts.pack.referenceSource = [...many];
project.prompts.pack.direction = { referencePhotos: [1] };
assert.deepEqual(grokReferenceImages(project), [many[0]]);
project.selectedImages = urls;
project.prompts.pack.referenceSource = [...urls];
project.prompts.pack.direction = { referencePhotos: [4, 2] };

// Simulate model descriptions of two cluttered shop posters. These are fixtures,
// not a vision benchmark. None of their product names are built into the rules.
const examples = [
  ["Bếp hồng ngoại", "One black cooktop, one circular cooking zone on the left, controls on the right, two side handles and a front knob.",
    "Macro close-up of the control panel showing 2200."],
  ["Ấm siêu tốc", "One mint kettle with a left spout, right handle, closed lid, front label and matching separate base with a cord.",
    "She lifts the kettle, opens the lid and pours."],
];
for (const [title, appearance, risky] of examples) {
  const product = { title, priceDisplay: "₫115.000" };
  const settings = { duration: 30, format: "product", writerPhotos: true };
  const ctx = { product, settings, images: urls.map(url => ({ url })) };
  for (const duration of [15, 30]) {
    const request = buildNarrationRequest({ ...ctx, settings: { ...settings, duration } });
    assert.equal(request.text.format.schema.properties.direction.properties.referencePhotos.maxItems, 3);
    assert.equal(request.text.format.schema.properties.direction.properties.skipPhotos.maxItems, 8);
    assert.match(request.input[0].content, /unselected head\/shape/);
    assert.match(request.input[0].content, /printed depictions/);
    assert.match(request.input[0].content, /assembled view/);
    assert.match(request.input[0].content, /packed-flat or folded-only/);
    assert.match(request.input[0].content, /skipPhotos/);
    assert.match(request.input[0].content, /one physical unit/);
    assert.match(request.input[0].content, /extra tools/);
    assert.ok(buildGptProjectPayload({ product, duration }).includes(PHOTO_REFERENCE_RULE));
  }
  const lines = [
    "Các bác xem thử mẫu này nha.", "Chỗ này nhìn rõ từng chi tiết.",
    "Để ở góc bếp là vừa.", "Các bác ghé giỏ xem thử nha.",
  ];
  const pack = assembleLocalPack({
    duration: 30, hasProductPhotos: true, direction: { appearance },
    scenes: lines.map((dialogue, i) => ({ dialogue, start: i * 7.5, end: (i + 1) * 7.5 })),
    sceneGoals: lines.map((phrase, i) => ({ phrase, spoken: "voiceover",
      visual: i === 1 ? risky : i === 2 ? "Animate the listing image." : "The full item remains clearly visible." })),
  }, ctx);
  const prompt = renderMasterPrompt(pack);
  assert.ok(prompt.includes(appearance));
  assert.ok(prompt.includes(PRODUCT_UNIT_LOCK_RULE));
  assert.deepEqual(readTimelineSpeech(prompt), lines);
  const web = validateWebReply(prompt.replace(PRODUCT_VIEW, risky).replace(PHOTO_REFERENCE_RULE, ""), 30);
  assert.deepEqual(readTimelineSpeech(web), lines);
  const two = splitPromptIntoTwoScenes(prompt);
  const three = splitPromptIntoThreeScenes(prompt);
  assert.ok(two.ok && three.ok);
  for (const part of [prompt, web, two.scene1, two.scene2, ...three.scenes]) {
    for (const rule of PRODUCT_LOCK_RULES) assert.equal(part.split(rule).length, 2);
    assert.ok(!part.includes(risky) && !part.includes("Animate the listing image."));
    assert.equal(protectProductViews(part), part);
  }
  assert.doesNotMatch(three.scene2, /Tight close-up|product resting on the counter|kitchen\/table/);
  const clip = buildCompactGrokScenePrompt({ durationSec: 8, dialogue: lines[1] },
    { timedShots: [{ subject: "product", angleEn: risky }] });
  assert.ok(clip.includes(PHOTO_REFERENCE_RULE) && /exactly one physical unit/.test(clip) && !clip.includes(risky));
  const legacyPrompt = prompt.replaceAll(PRODUCT_UNIT_LOCK_RULE, LEGACY_PRODUCT_UNIT_LOCK_RULE);
  assert.equal(applyVideoQualityRules(legacyPrompt), prompt);
  const v388Prompt = prompt.replaceAll(PRODUCT_UNIT_LOCK_RULE, LEGACY_PRODUCT_UNIT_LOCK_RULE_V388);
  assert.equal(applyVideoQualityRules(v388Prompt), prompt);
}
assert.match(PRODUCT_UNIT_LOCK_RULE, /second copy of the same item/);
assert.match(PRODUCT_UNIT_LOCK_RULE, /invent contents/);
assert.match(PRODUCT_UNIT_LOCK_RULE, /invent extra tools or pieces/);
assert.doesNotMatch(PRODUCT_BRIEF_RULE, /group-layout photo of that count/);
const mixed = "VIDEO OBJECTIVE\n\n" + LEGACY_PRODUCT_UNIT_LOCK_RULE + "\n" + PRODUCT_UNIT_LOCK_RULE;
assert.ok(applyVideoQualityRules(mixed).includes(PRODUCT_UNIT_LOCK_RULE));
assert.ok(!applyVideoQualityRules(mixed).includes(LEGACY_PRODUCT_UNIT_LOCK_RULE));
const v388 = "VIDEO OBJECTIVE\n\n" + LEGACY_PRODUCT_UNIT_LOCK_RULE_V388;
assert.ok(applyVideoQualityRules(v388).includes(PRODUCT_UNIT_LOCK_RULE));
assert.ok(!applyVideoQualityRules(v388).includes(LEGACY_PRODUCT_UNIT_LOCK_RULE_V388));
console.log("Reference photo selection, poster handling, Web, split and compact prompts OK");
