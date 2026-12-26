import assert from "node:assert/strict";
import {
  buildNarrationRequest, buildNarrationExpandRequest, prepareNarration, assembleLocalPack,
  renderMasterPrompt, reviewPack, resolvePriceMode,
} from "../src/core/content-engine.js";
import { readTimelineSpeech, replaceTimelineSpeech, speechSeconds } from "../src/core/sales-voice.js";
import { legacyWebInstructions, PRESENTER_GOALS, refreshUniversal, universalSections } from "../src/core/universal.js";
import { buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { webRequest } from "../src/core/web-flow.js";

const product = {
  title: "COMBO 20 BỊCH Khăn Giấy Cappy GiaGia 1000Lượt Rút/20G 140x170 mm Dập Vân 8D",
  priceDisplay: "₫69.000",
};
const settings = { duration: 30, format: "hybrid", writerPhotos: true, priceMode: "soft_price", usePagePrice: true };
const price = resolvePriceMode(product, settings.priceMode, settings);
const ctx = { settings, price, product, images: [{ dataUrl: "pack" }], character: { images: ["face"] } };
const unit = "Tính ra mỗi bịch ba ngàn bốn trăm năm mươi đồng.";
for (const build of [buildNarrationRequest, buildNarrationExpandRequest]) {
  const req = build(ctx);
  const schema = req.text.format.schema;
  assert.ok(schema.required.includes("sceneGoals"));
  const goal = schema.properties.sceneGoals.items;
  assert.deepEqual(goal.required, ["phrase", "visual", "spoken"]);
  assert.equal(goal.properties.delivery, undefined);
  assert.deepEqual(goal.properties.spoken.enum, ["dialogue", "voiceover"]);
  assert.ok(req.input[0].content.includes(PRESENTER_GOALS));
  assert.match(req.input[0].content, /including consecutive scenes/);
  const hands = build({ ...ctx, settings: { ...settings, format: "hands" } });
  assert.match(hands.input[0].content, /Set spoken to "voiceover" for every scene goal/);
  assert.ok(!hands.input[0].content.includes(PRESENTER_GOALS));
  assert.match(req.input[0].content, /Leave framing, camera movement/);
  assert.doesNotMatch(req.input[0].content, /Do not write shots|return one short English visual and the delivery mode/);
  assert.equal(JSON.parse(req.input[1].content[0].text).price.unitLine, unit);
  const short = build({ ...ctx, settings: { ...settings, duration: 15 } });
  assert.deepEqual(short.text.format.schema.properties.sceneGoals, schema.properties.sceneGoals);
  assert.match(short.input[0].content, /Let the model decide when to change shots/);
}
const lines = [
  "Các bác mua khăn giấy lẻ từng bịch, có khi nào ngồi tính hết bao nhiêu một tháng chưa?",
  "Nguyên combo hai mươi bịch khăn giấy Cappy GiaGia này chưa tới bảy mươi ngàn.",
  unit,
  "Một tờ ngang mười bốn phân, dài mười bảy phân, xòe ra là thấy rõ khổ giấy.",
  "Các bác nhìn mặt giấy nè, từng đường vân nổi lên trên nền giấy trắng.",
  "Mua cả combo như vầy thì đỡ mất công đi mua lắt nhắt hoài.",
  "Ưng thì các bác ghé giỏ hàng nha.",
];
const sceneGoals = [
  { phrase: "mua khăn giấy lẻ", spoken: "voiceover", visual: "The selected pack is clearly recognizable." },
  { phrase: "combo hai mươi bịch", spoken: "dialogue", visual: "Show the matching packs together." },
  { phrase: "tính ra mỗi bịch", spoken: "dialogue", visual: "A single matching pack stands out from the bundle." },
  { phrase: "mười bốn phân", spoken: "voiceover", visual: "Show the full outline of one sheet." },
  { phrase: "từng đường vân", spoken: "voiceover", visual: "The embossed texture is visible on the sheet." },
  { phrase: "mua cả combo", spoken: "dialogue", visual: "The full bundle is ready for household use." },
  { phrase: "các bác ghé giỏ", spoken: "voiceover", visual: "The matching packs and the complete bundle remain visible." },
];
const raw = JSON.stringify({ scripts: { direct: lines.join(" ") }, buyerNeed: "Mua giấy", sellingPoint: "Combo", sceneGoals });
const script = prepareNarration(raw, ctx, "direct");
const pack = assembleLocalPack(script, ctx);
const auto = prepareNarration(JSON.stringify({
  ...JSON.parse(raw), scripts: { direct: lines.slice(0, -1).join(" ") },
  sceneGoals: sceneGoals.slice(0, -1).reverse(),
}), ctx);
const autoPack = assembleLocalPack(auto, ctx);
assert.match(autoPack.scenes.at(-1).dialogue, /giỏ/);
assert.equal(autoPack.scenes.at(-1).spoken, "dialogue");
assert.deepEqual(autoPack.scenes.slice(0, -1).map(s => s.spoken), sceneGoals.slice(0, -1).map(g => g.spoken));
assert.ok(autoPack.scenes[3].visual.includes(sceneGoals[3].visual));
const review = { ...ctx, product: { title: "Khăn giấy", priceDisplay: "₫69.000" }, settings: { ...settings, reviewing: true } };
assert.equal(JSON.parse(buildNarrationRequest(review).input[1].content[0].text).variety.priceLine, price.phrase);
const prompt = renderMasterPrompt(pack);
const parts = universalSections(prompt);
assert.equal(parts.length, 9);
assert.equal(pack.duration, speechSeconds(pack.voiceScript)); // flexible: duration follows the spoken read time
assert.equal(pack.requestedDuration, 30);
assert.ok(!reviewPack(pack, product, []).some(n => n.item === "Giá" && n.status === "fail"));
assert.throws(() => prepareNarration(raw.replace(unit, "Tính ra mỗi bịch hai ngàn đồng."), ctx, "direct"), /giá|tiền/i);
assert.deepEqual(readTimelineSpeech(prompt), lines);
assert.match(parts[3], /Follow the labels in VIDEO STORY/);
assert.doesNotMatch(prompt, /only in the first and last scenes|Every middle scene shows the product alone/);
assert.match(parts[6], /Choose natural framing/);
assert.match(parts[8], /strap or loop/);
assert.deepEqual(pack.scenes.map(s => s.spoken), sceneGoals.map(g => g.spoken));
for (const [i, goal] of sceneGoals.entries()) {
  assert.ok(pack.scenes[i].visual.includes(goal.visual));
  assert.equal(pack.scenes[i].visual, goal.visual, "the speech label carries the role without prescribing a pose");
  const label = goal.spoken === "dialogue" ? "Dialogue" : "Voiceover";
  assert.ok(parts[5].includes(`${label}:\n"${lines[i]}"`));
}
assert.doesNotMatch(parts[5], /sceneGoals|undefined/);

const repeated = assembleLocalPack({
  ...script, sceneGoals: sceneGoals.map((goal, i) => i === lines.length - 1 ? { ...goal, visual: sceneGoals[0].visual } : goal),
}, ctx);
assert.equal(repeated.scenes.at(-1).spoken, "voiceover");
assert.notEqual(repeated.scenes.at(-1).visual, repeated.scenes[0].visual);

// v2.7.40 saved the mode on each scene and could add an invitation without a goal.
const legacy = structuredClone(pack);
legacy.sceneGoals = sceneGoals.slice(0, -1).map(({ phrase, visual }) => ({ phrase, visual }));
const oldModes = legacy.scenes.map((s, i) => i === 0 || i === lines.length - 1 ? "dialogue" : "voiceover");
legacy.scenes.forEach((s, i) => { s.spoken = oldModes[i]; });
const restored = refreshUniversal(legacy, renderMasterPrompt(legacy));
assert.deepEqual(legacy.scenes.map(s => s.spoken), oldModes);
assert.deepEqual(readTimelineSpeech(restored), lines);

for (const format of ["hands", "pov", "product", "hybrid"]) {
  const hidden = assembleLocalPack(script, { ...ctx, settings: { ...settings, format }, character: format === "hybrid" ? null : ctx.character });
  assert.ok(hidden.scenes.every(s => s.spoken === "voiceover" && !/presenter/.test(s.visual)));
  assert.doesNotMatch(renderMasterPrompt(hidden), /Follow the labels in VIDEO STORY/);
}
const revised = lines.slice();
revised[3] = "Mẫu này có khổ lớn.";
pack.scenes[3].dialogue = revised[3];
const updated = refreshUniversal(pack, replaceTimelineSpeech(prompt, revised));
assert.deepEqual(readTimelineSpeech(updated), revised);
assert.equal(pack.scenes[3].spoken, "dialogue");
assert.equal(pack.scenes[4].spoken, "voiceover");
assert.ok(!updated.includes(sceneGoals[3].visual) && updated.includes(sceneGoals[4].visual));
const manual = "My approved visual.";
const edited = updated.replace(pack.scenes[3].visual, manual);
Object.assign(pack.scenes[3], { manualVisual: true, visual: manual });
assert.ok(refreshUniversal(pack, edited).includes(manual));
assert.equal(pack.scenes[3].spoken, "dialogue");

for (const visual of ["She lifts the bottle by its strap.", "Twist the cap.", "Switch the flashlight on.",
  "Show the filter inside the unit.", "Pan left and zoom in.", "Acc 1 points at the bundle.", "A detail. Then take another shot."]) {
  const unsafe = assembleLocalPack({ ...script, sceneGoals: [{ phrase: "combo hai mươi bịch", visual, spoken: "voiceover" }] }, ctx);
  assert.ok(!renderMasterPrompt(unsafe).includes(visual));
  assert.equal(unsafe.scenes[1].spoken, "dialogue");
  assert.match(unsafe.scenes[1].visual, /holds and presents the product/);
  assert.doesNotMatch(unsafe.scenes[1].visual, /Twist the cap|Switch the flashlight|lifts the bottle/);
}
const torch = { title: "Đèn pin cầm tay COB USB-C", priceDisplay: "₫89.000", skus: [{ name: "Mặc định", price: "₫89.000", priceSource: "sku" }] };
const torchHold = "A natural one-hand grip holds the flashlight body.";
const torchHang = "The flashlight hangs from its listed hook.";
const torchPack = assembleLocalPack({
  ...script,
  scenes: [
    { start: 0, end: 8, dialogue: "Đèn pin cầm tay này chiếu sáng rõ." },
    { start: 8, end: 16, dialogue: "Có móc treo, treo lên kệ cũng được." },
    { start: 16, end: 24, dialogue: "Bác nào cần thì bấm giỏ hàng nha." },
  ],
  sceneGoals: [
    { phrase: "Đèn pin cầm tay", spoken: "dialogue", visual: torchHold },
    { phrase: "móc treo", spoken: "dialogue", visual: torchHang },
    { phrase: "bấm giỏ hàng", spoken: "dialogue", visual: "Keep the complete product clearly visible." },
  ],
}, { ...ctx, product: torch });
assert.equal(torchPack.scenes[0].visual, torchHold);
assert.equal(torchPack.scenes[1].visual, torchHang);
const torchReq = buildNarrationRequest({ model: "gpt-6.2-sol", product: torch, settings: { duration: 30, format: "hybrid" } });
assert.match(JSON.stringify(torchReq), /natural hold or grip is allowed/);
assert.match(torchReq.input[0].content, /product-typical handling/);
assert.match(torchReq.input[0].content, /cầm món nói với máy/);
const web = { product, duration: 30, priceMode: "soft_price", skuPrice: product.priceDisplay, pricePhrase: price.phrase, videoStyle: "hybrid", characterLabel: "Acc 1" };
for (const build of [buildGptWebPrompt, buildGptProjectPayload]) {
  const request = build({ ...web, systemPrompt: legacyWebInstructions(30) + "\nCustom environment." });
  assert.ok(request.includes("Custom environment.") && request.includes(PRESENTER_GOALS));
  assert.ok(request.includes(unit));
  assert.match(request, /one concise visual goal/);
  assert.equal(request.split("Under VIDEO OBJECTIVE").length, 2);
  assert.ok(!build({ ...web, videoStyle: "hands" }).includes(PRESENTER_GOALS));
  assert.ok(build({ ...web, duration: 15 }).includes(PRESENTER_GOALS));
  assert.ok(!build({ ...web, product: { ...product, title: "Combo 10 bịch hoặc 20 bịch" } }).includes(unit));
}
for (const projectUrl of ["https://chatgpt.com/", "https://chatgpt.com/g/project"]) {
  assert.ok(webRequest({ projectUrl, product, duration: 30, settings: {}, presenter: true }).includes(PRESENTER_GOALS));
}
console.log("30s scene goals, presenter, edits, product safety, bundle pricing and Web passed.");
