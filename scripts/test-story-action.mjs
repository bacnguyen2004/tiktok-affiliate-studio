import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assembleLocalPack, buildNarrationRequest, buildNarrationExpandRequest, prepareNarration,
  renderMasterPrompt, reviewPack,
} from "../src/core/content-engine.js";
import { readTimelineSpeech, replaceTimelineSpeech } from "../src/core/sales-voice.js";
import { buildLocalDraft } from "../src/core/prompt-engine.js";
import { buildChatGptBundle } from "../src/core/chatgpt-manual.js";
import { adaptWebRules } from "../src/core/gpt-web.js";
import { validateWebReply, webRequest } from "../src/core/web-flow.js";
import {
  MOTION_GUIDE, PRODUCT_VISIBILITY, refreshUniversal, universalSections, visibilityWebInstructions, webInstructions,
} from "../src/core/universal.js";

const read = name => readFileSync(new URL("../docs/samples/" + name + "-stable-v7.txt", import.meta.url), "utf8").trim();
const scale = read("smart-scale");
const decor = read("tet-han-hoan");
const examples = [
  {
    title: "Smart Body Scale", lines: readTimelineSpeech(scale),
    actions: ["She lays the USB cable beside the scale.", "She arranges the tape and cable side by side and withdraws her hand."],
    goal: "Show the USB charging option.", phrase: "Mẫu đen này sạc USB",
  },
  {
    title: "Tết Hân Hoan", lines: readTimelineSpeech(decor),
    actions: ["She settles into a portrait pose.", "She steps aside to make room for the family."],
    goal: "Show how the display frames a portrait.", phrase: "góc chụp áo dài đầu năm",
  },
];
for (const duration of [15, 30]) {
  for (const { title, lines, actions, goal, phrase } of examples) {
    const ctx = { product: { title }, settings: { duration, format: "hybrid" }, character: { images: ["face"] } };
    for (const build of [buildNarrationRequest, buildNarrationExpandRequest]) {
      const request = build(ctx);
      const fields = request.text.format.schema.properties;
      assert.equal(fields.visualIdeas, undefined);
      assert.deepEqual(fields.direction.properties.objectives.required, ["direct"]);
      assert.ok(request.input[0].content.includes(MOTION_GUIDE));
    }
    const direction = {
      objectives: { direct: { phrase, goal }, benefit: { phrase: "theo dõi bằng Bluetooth", goal: "Explain Bluetooth tracking." } },
      creative: "Set all three takes in the same location.",
      camera: "Use a steady frame. Keep the item clearly visible for at least 90% of each take.",
    };
    const visualIdeas = lines.map((phrase, i) => ({
      phrase, visual: "The product stays stationary in view " + i + ".", beat: "Beat " + i,
      action: ["She greets the viewer.", ...actions, "She nods."][i],
      spoken: i === 1 || i === 2 ? "voiceover" : "dialogue",
    }));
    const scenes = lines.map((dialogue, i) => ({ dialogue, start: duration * i / 4, end: duration * (i+1) / 4 }));
    const base = { scenes, direction, visualIdeas, voiceChoice: "direct" };
    const pack = assembleLocalPack(base, ctx);
    const text = renderMasterPrompt(pack);
    const parts = universalSections(text);
    assert.equal(parts.length, 9);
    assert.ok(parts[0].includes(goal));
    assert.doesNotMatch(text, /Bluetooth|three takes|each take|at least 90%/i);
    assert.equal(text.match(/70–90%/g)?.length, 1);
    assert.ok(parts[8].includes(MOTION_GUIDE) && parts[8].includes(PRODUCT_VISIBILITY));
    assert.ok(parts[5].indexOf(actions[0]) >= 0 && parts[5].indexOf(actions[0]) < parts[5].indexOf(actions[1]));
    assert.deepEqual(readTimelineSpeech(text), lines);
    assert.equal(reviewPack(pack, ctx.product, []).some(note => note.item === "Chuyển động"), false);
    assert.equal(validateWebReply(text, duration), text);
    const changed = [...lines];
    changed[1] = "Cùng xem kỹ hơn chiếc máy này nha.";
    pack.scenes[1].dialogue = changed[1];
    const updated = refreshUniversal(pack, replaceTimelineSpeech(text, changed));
    assert.ok(!updated.includes(goal) && !updated.includes(actions[0]));
    assert.deepEqual(readTimelineSpeech(updated), changed);
    pack.voiceChoice = "benefit";
    pack.scenes[1].dialogue = changed[1] = "Mẫu này có thể theo dõi bằng Bluetooth.";
    const switched = refreshUniversal(pack, replaceTimelineSpeech(updated, changed));
    assert.ok(universalSections(switched)[0].includes("Explain Bluetooth tracking."));
    const custom = switched.replace("Explain Bluetooth tracking.", "My custom objective.");
    pack.voiceChoice = "direct";
    pack.scenes[1].dialogue = lines[1];
    assert.ok(refreshUniversal(pack, replaceTimelineSpeech(custom, lines)).includes("My custom objective."));
    const duplicate = visualIdeas.map((idea, i) => i === 2 ? { ...idea, action: actions[0] } : idea);
    assert.equal(renderMasterPrompt(assembleLocalPack({...base, visualIdeas: duplicate}, ctx)).split(actions[0]).length, 2);
    const config = { duration, format: "product" };
    assert.ok(buildLocalDraft({ product: ctx.product, config }).masterPrompt.includes(MOTION_GUIDE));
    assert.ok(buildChatGptBundle(ctx, null, config).includes(MOTION_GUIDE));
    for (const projectUrl of ["https://chatgpt.com/", "https://chatgpt.com/g/project"]) {
      const request = webRequest({ product: ctx.product, duration, projectUrl, settings: config });
      assert.ok(request.includes(MOTION_GUIDE));
    }
  }
}
const web = scale.replace("Acc 1 answers", "Set all three takes here. Acc 1 answers")
  .replace("Use two fixed", "Keep it visible for at least 90% of each take. Use two fixed");
const normalized = validateWebReply(web, 15);
assert.doesNotMatch(normalized, /three takes|each take|at least 90%/i);
assert.deepEqual(readTimelineSpeech(normalized), readTimelineSpeech(scale));
assert.equal(adaptWebRules(visibilityWebInstructions(30) + "\nExtra style", 15), webInstructions(15) + "\nExtra style");
const ctx = { product: { title: "Bộ trang trí" }, settings: { duration: 15, priceMode: "no_price" } };
const direction = { objectives: { direct: { phrase: "góc chụp ảnh", goal: "Show the portrait corner." } } };
const narration = prepareNarration(JSON.stringify({ buyerNeed: "Trang trí", sellingPoint: "Phông nền", direction,
  scripts: { direct: ["Cả nhà xem bộ này nha.", "Mình có góc chụp ảnh cho cả nhà.", "Ghé giỏ xem thêm nghen."] },
}), ctx, "direct");
assert.ok(renderMasterPrompt(assembleLocalPack(narration, ctx)).includes("Show the portrait corner."));
console.log("V7 middle actions, still products, selected objectives, speech, Web and drafts OK");
