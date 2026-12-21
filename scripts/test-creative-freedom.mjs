import assert from "node:assert/strict";
import { buildNarrationRequest, buildNarrationExpandRequest, prepareNarration, assembleLocalPack, renderMasterPrompt, reviewMasterPrompt } from "../src/core/content-engine.js";
import { readTimelineSpeech, replaceTimelineSpeech } from "../src/core/sales-voice.js";
import { HEADINGS, PRODUCT_VISIBILITY, baseWebInstructions, composeVisual, universalSections, refreshUniversal } from "../src/core/universal.js";
import { webRequest, validateWebReply } from "../src/core/web-flow.js";
import { buildGrokChatText, grokAttachCharacter } from "../src/core/grok-chat.js";
import { buildLocalDraft } from "../src/core/prompt-engine.js";
import { buildChatGptBundle } from "../src/core/chatgpt-manual.js";
import { apiSystemPrompt, DEFAULT_GPT_WEB_SYSTEM, adaptWebRules } from "../src/core/gpt-web.js";

// Simulated model responses. The application must follow the plan, even for an unfamiliar item.
const cases = [
  ...["Máy ép tóc", "Máy duỗi tóc", "Máy uốn tóc", "Máy làm xoăn", "Lược điện", "Máy tạo kiểu tóc", "Máy sấy tóc"]
    .map(name => [name, "Getting ready at a vanity", "Quiet dressing room tone"]),
  ["Nồi hấp Bear", "Meal preparation in a family kitchen", "Soft clink of bowls"],
  ["Set trang trí Tết", "Festive living room", "Paper rustling"],
  ["Dây chuyền", "A fitting room", "Fabric rustling"],
  ["Cà phê", "A balcony in the morning", "Distant birds"],
  ["Máy chiếu", "Movie night at home", "Quiet evening ambience"],
  ["Túi xách", "Outside a cafe", "Street ambience"],
  ["Máy hút bụi", "An apartment hallway", "Subtle room tone"],
  ["Mỹ phẩm", "A skincare shelf", "Bathroom ambience"],
  ["Đồ ăn vặt", "Office desk", "Faint keyboard sounds"],
  ["Ống định âm cho đàn kalimba", "A musician's rehearsal space", "Quiet rehearsal room tone"],
];
for (const [title, environment, ambience] of cases) {
  for (const duration of [15, 30]) {
    const ctx = { product: { title, categoryPath: "Test / " + title }, settings: { duration, format: "hybrid", writerPhotos: true, priceMode: "no_price" },
      character: { images: ["face"], lock: "Keep the original face." }, images: [{ dataUrl: "photo" }] };
    for (const build of [buildNarrationRequest, buildNarrationExpandRequest]) {
      const request = build(ctx);
      assert.ok(request.text.format.schema.required.includes("direction"));
      assert.equal(request.text.format.schema.properties.visualIdeas, undefined);
      assert.ok(request.input[0].content.includes(PRODUCT_VISIBILITY));
      assert.match(request.input[0].content, /silently review each proposed story/);
      assert.match(request.input[0].content, /Universal Product Creative System/);
      assert.equal(request.input[1].content[1].image_url, "photo");
      const packet = JSON.parse(request.input[1].content[0].text);
      assert.equal(packet.directionContext.category, "Test / " + title);
      assert.equal(packet.directionContext.environment, "");
      assert.equal(packet.directionContext.character.lock, ctx.character.lock);
      assert.equal(packet.directionContext.format, "hybrid");
      assert.ok(!JSON.stringify(request).includes("kitchen_appliance"));
    }
    const lines = ["Mọi người coi mẫu này nha.", "Đây là chi tiết mình muốn giới thiệu.", "Ghé giỏ xem thêm nha."];
    const direction = { objective: "Explore " + title, creative: "Build a story around " + environment, environment, ambience,
      appearance: "A photographed detail.", character: "A candid glance.", outfit: "Linen shirt", camera: "Use the available reflections in " + environment };
    const visualIdeas = lines.map((phrase, i) => ({
      phrase, beat: "Beat " + i, visual: environment + " moment " + i, spoken: i === 1 ? "voiceover" : "dialogue",
      delivery: ["Warm opening", "Lean into this detail", "Relaxed invitation"][i], requiresPhoto: i === 1,
    }));
    const raw = JSON.stringify({ buyerNeed: title, sellingPoint: title, scripts: { direct: lines }, direction, visualIdeas });
    const narration = prepareNarration(raw, ctx, "direct");
    const pack = assembleLocalPack(narration, ctx);
    const text = buildGrokChatText({ masterPrompt: renderMasterPrompt(pack) });
    const parts = universalSections(text);
    assert.equal(parts.length, 9);
    assert.ok(parts[8].includes(PRODUCT_VISIBILITY));
    assert.equal(parts[4], environment);
    assert.ok(parts[1].includes(direction.appearance) && parts[2].includes(direction.creative) && parts[3].includes(direction.character));
    if (title === "Cà phê" && duration === 30) {
      const voiced = renderMasterPrompt({ ...pack, direction: { ...pack.direction, character: "Use the Acc 1 presenter identity. Deliver in a young Southern Vietnamese woman's voice, with a flash of shared annoyance." } });
      const presence = universalSections(voiced)[3];
      assert.match(presence, /Acc 1 presenter identity/);
      assert.doesNotMatch(presence, /Southern|annoyance|woman's voice/i);
    }
    assert.equal(parts[6], direction.camera);
    assert.ok(parts[7].includes(ambience));
    for (const idea of visualIdeas) assert.ok(parts[5].includes(idea.visual) && parts[7].includes(idea.delivery));
    assert.deepEqual(readTimelineSpeech(text), lines);
    assert.deepEqual(reviewMasterPrompt(text), []);
    assert.equal(pack.scenes.at(-1).end, pack.duration);
    assert.equal(validateWebReply(text, pack.duration), text);
    assert.throws(() => validateWebReply(text, pack.duration + 3));
    assert.throws(() => validateWebReply(text.split("ESSENTIAL REQUIREMENTS")[0], pack.duration));
    assert.equal(grokAttachCharacter({ ...pack, masterPrompt: text }), true);
    if (title.includes("tóc")) assert.doesNotMatch(text, /kitchen|cookware|black plates|lit display/i);
    const manual = assembleLocalPack(narration, { ...ctx, settings: { ...ctx.settings, environment: "Chosen set", outfit: "Cotton tee" } });
    assert.equal(manual.environment, "Chosen set");
    assert.equal(manual.outfit, "Cotton tee");
    const noPhotos = { ...ctx, settings: { ...ctx.settings, writerPhotos: false, format: "hands" } };
    const hidden = assembleLocalPack(prepareNarration(raw, noPhotos), noPhotos);
    assert.doesNotMatch(renderMasterPrompt(hidden), /A photographed detail|moment 1|Candid glance|Linen shirt|^Dialogue:/im);
    const edited = [lines[0], "Xem thử một ý khác nha.", lines[2]];
    pack.scenes[1].dialogue = edited[1];
    const revised = refreshUniversal(pack, replaceTimelineSpeech(text + "\nCUSTOM", edited));
    assert.deepEqual(readTimelineSpeech(revised), edited);
    assert.doesNotMatch(revised, /Lean into this detail|moment 1/);
    assert.ok(revised.endsWith("CUSTOM"));
    assert.match(revised, /design a distinct image/);
    pack.scenes[1].dialogue = lines[1];
    assert.equal(refreshUniversal(pack, replaceTimelineSpeech(revised, lines)), text + "\nCUSTOM");
    const original = pack.scenes[0].visual;
    pack.scenes[0].manualVisual = true;
    pack.scenes[0].visual = "A hand-edited opening";
    pack.scenes[0].dialogue = "Đổi cách mở đầu nha.";
    const updated = refreshUniversal(pack, text.replace(original, pack.scenes[0].visual));
    assert.match(updated, /A hand-edited opening/);
    assert.doesNotMatch(updated, /Warm opening/);
    const config = { duration, environment: "Chosen set", format: "hands" };
    const draft = universalSections(buildLocalDraft({ product: ctx.product, config }).masterPrompt);
    assert.equal(draft[4], "Chosen set");
    assert.ok(draft[8].includes(PRODUCT_VISIBILITY));
    const manualBundle = buildChatGptBundle({ product: ctx.product }, null, config);
    assert.ok(manualBundle.includes(HEADINGS.join("\n")) && manualBundle.includes(PRODUCT_VISIBILITY));
    for (const projectUrl of ["https://chatgpt.com/", "https://chatgpt.com/g/project"]) {
      const request = webRequest({ marker: "Studio-test", projectUrl, product: ctx.product, duration, presenter: true, settings: config });
      assert.ok(request.includes(HEADINGS.join("\n")) && request.includes("Chosen set") && request.includes(duration + "-second"));
      assert.ok(request.includes(PRODUCT_VISIBILITY));
      assert.doesNotMatch(request, /Master Prompt V[56]|scripts\.direct|alternateOpenings/);
    }
  }
}
assert.equal(apiSystemPrompt(adaptWebRules(DEFAULT_GPT_WEB_SYSTEM, 15), 15, true), "");
assert.equal(apiSystemPrompt(DEFAULT_GPT_WEB_SYSTEM + "\nMy own preference", 15, true), "My own preference");
assert.equal(adaptWebRules(baseWebInstructions(15) + "\nMy preference", 30), DEFAULT_GPT_WEB_SYSTEM + "\nMy preference");
const interior = composeVisual({
  motion: "finished",
  visual: "Frame the open pot beside its already detached lid-and-filter assembly, with the pictured mesh clearly resolved.",
  action: "",
});
assert.match(interior, /whole product from the outside/);
assert.doesNotMatch(interior, /mesh|filter|open pot/i);
const pour = composeVisual({
  motion: "natural",
  visual: "Acc 1 tilts the closed pot and pours tea into the glass.",
  action: "The stream lands in the cup and Acc 1 sets the pot back down.",
});
assert.match(pour, /pours tea/);
assert.doesNotMatch(pour, /internal part/);
const cartridge = composeVisual({
  motion: "finished",
  visual: "Show the filter cartridge removed from the bottle housing.",
  action: "",
});
assert.match(cartridge, /whole product from the outside/);
assert.doesNotMatch(cartridge, /cartridge/);
console.log("V7 simulated writer, Web, draft, approval, voice edits and Grok:", cases.length, "products x 2 durations");
