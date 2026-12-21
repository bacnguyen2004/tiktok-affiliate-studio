import assert from "node:assert/strict";
import {
  assembleLocalPack, buildNarrationRequest, narrationNeedsExpand, prepareNarration,
  renderMasterPrompt, reviewPack, reviewMasterPrompt,
} from "../src/core/content-engine.js";
import {
  countSpeech, readTimelineSpeech, replaceTimelineSpeech, speechSeconds, syncSpeech, voiceFeedback,
} from "../src/core/sales-voice.js";
import { promptSeconds, refreshUniversal, universalSections, webInstructions } from "../src/core/universal.js";
import { adaptWebRules, apiSystemPrompt, buildGptProjectPayload, buildGptWebPrompt } from "../src/core/gpt-web.js";
import { validateWebReply, webRequest } from "../src/core/web-flow.js";

const product = {
  title: "Combo Khánh Quạt Tết & Dải Treo Dê 3D Tặng Quạt Hoa 2027",
  priceDisplay: "₫39.000",
  descriptionRaw: "Khánh quạt chữ Tết vàng. Hai dải treo hình dê nổi, có lời chúc năm mới và tua rua đỏ. Tặng quạt hoa 2027.",
};
const settings = { duration: 30, usePagePrice: true, priceMode: "soft_price", format: "hybrid", reviewing: true };
const ctx = { product, settings, character: { images: ["ref"] } };
const req = buildNarrationRequest(ctx);
const packet = JSON.parse(req.input[1].content[0].text);
assert.ok(packet.target.flexible && !packet.target.mustReachMin);
assert.ok(!packet.target.min && !packet.target.max);
assert.match(packet.target.lengthRule, /dài hơn 30 giây/);
assert.doesNotMatch(JSON.stringify(req.input), /110–115|5–6 câu|Kéo tới khung tiếng/);
assert.ok(req.text.format.schema.properties.sceneGoals.maxItems >= 10);
assert.match(JSON.stringify(packet.product.points), /lời chúc năm mới/);
const mixed = buildNarrationRequest({ ...ctx, product: {
  title: "Túi đeo", priceDisplay: product.priceDisplay,
  skus: [{ name: "Túi 20cm" }, { name: "Túi 26cm" }],
  descriptionRaw: "Túi 20cm có dây ngắn. Túi 26cm có ngăn riêng. Liên hệ Zalo 0900000000",
} });
assert.doesNotMatch(mixed.input[1].content[0].text, /Zalo|0900000000|20cm có dây|26cm có ngăn/);
assert.equal(narrationNeedsExpand({ voiceOptions: { direct: "Một món đơn giản." } }, 30), false);
assert.equal(narrationNeedsExpand({ voiceOptions: { direct: "Một món đơn giản." } }, 15), true);

const catalog = [
  "Combo treo Tết này có nguyên cặp dê nổi, nhìn là ra chủ đề Đinh Mùi liền.",
  "Mẫu Dê đỏ có khánh quạt đỏ với chữ Tết vàng, làm điểm nhấn ngay giữa bộ.",
  "Hai dải treo hai bên có lời chúc năm mới, phía dưới còn có tua rua đỏ.",
  "Bộ này giá khoảng bốn mươi ngàn, có quạt hoa 2027 tặng kèm để phối chung.",
  "Treo cả bộ lên tường phòng khách là có một góc đón xuân đúng năm con Dê, khỏi lựa từng món cho hợp nhau.",
  "Ưng bộ này thì các bác ghé giỏ nha.",
];
const feedback = voiceFeedback(catalog.join(" "), 30);
assert.match(feedback.notes.join(" "), /đặc điểm liên tiếp/);
assert.match(feedback.notes.join(" "), /đổi nhịp/);

// The 2.7.42 writer padded this actual 79-word read to 21 seconds.
const kettleLines = [
  "Sáng nhà mình vừa pha cà phê vừa pha mì thì lựa ấm rộng rãi chút, các bác.",
  "Cái ấm siêu tốc hai lít rưỡi này có giá dưới một trăm hai mươi ngàn.",
  "Đế điện rời nên lúc rót, các bác nhấc riêng cái ấm, dây vẫn nằm dưới bàn.",
  "Nhà có mấy người cần nước nóng cùng lúc thì đun một mẻ, đỡ phải chia ra đun từng lượt.",
  "Các bác lấy ấm này trong giỏ nha.",
];
const kettle = { ...ctx, product: { title: "Ấm siêu tốc 2.5L GD-ST20 1500W đế điện rời", priceDisplay: "₫115.000" } };
const kettleScript = prepareNarration(JSON.stringify({
  scripts: { direct: kettleLines.join(" ") }, buyerNeed: "Nước nóng", sellingPoint: "Đế điện rời",
  sceneGoals: kettleLines.map((line, i) => ({
    phrase: line.split(" ").slice(0, 6).join(" "), visual: "The complete kettle is visible.",
    spoken: i === 1 ? "voiceover" : "dialogue", delivery: "curious",
  })),
}), kettle, "direct");
const kettlePack = assembleLocalPack(kettleScript, kettle);
const kettlePrompt = renderMasterPrompt(kettlePack);
assert.equal(countSpeech(kettlePack.voiceScript), 79);
assert.equal(kettlePack.duration, 19);
assert.equal(speechSeconds(kettlePack.voiceScript.replace(/[.,]/g, "")), 19);
assert.equal(kettlePack.scenes.at(-1).end, 19);
assert.deepEqual(readTimelineSpeech(kettlePrompt), kettleLines);
assert.doesNotMatch(universalSections(kettlePrompt)[7], /Line \d+ —|breath|pause|leave a beat/i);
assert.match(universalSections(kettlePrompt)[7], /flow across every picture cut/);
assert.doesNotMatch(req.input[0].content, /lấy hơi|Set delivery for each sentence/iu);
assert.ok(speechSeconds("Quạt hoa 2027 treo trên khánh quạt chữ Tết. ".repeat(5))
  > speechSeconds("Quạt hoa năm treo trên khánh quạt chữ Tết. ".repeat(5)));
const rows = [
  ["Chưa tới bốn mươi ngàn là cái khánh giữa hay nguyên bộ vậy các bác?", "curious", "The full wall set is visible."],
  ["Nguyên bộ luôn nha!", "answer", "The complete matching set stays mounted."],
  ["Cái khánh quạt chữ Tết ở giữa, hai bên là cặp dê nổi.", "detail", "The gold lettering sits between the raised goat motifs."],
  ["Mấy cái quạt hoa ghép thành số hai không hai bảy cũng được tặng kèm đó.", "value", "The numbered fan rosettes are clearly visible."],
  ["Đỡ nhất là khỏi phải lựa từng món coi màu nào đi với màu nào.", "benefit", "The matching colors tie the decorations together."],
  ["Ưng bộ này thì các bác ghé giỏ nha.", "invite", "The finished arrangement remains unobstructed."],
];
function generate(data, auto = false) {
  const raw = JSON.stringify({
    buyerNeed: "Trang trí tường", sellingPoint: "Bộ phối sẵn",
    scripts: { direct: data.map(([line]) => line).join(" ") },
    alternateOpenings: { direct: "Chưa tới bốn mươi ngàn mà có cả bộ treo Tết." },
    sceneGoals: data.map(([line, delivery, visual]) => ({
      phrase: line.split(" ").slice(0, 6).join(" "), visual, delivery,
      spoken: delivery === "detail" ? "voiceover" : "dialogue",
    })).reverse(),
  });
  return assembleLocalPack(prepareNarration(raw, ctx, auto ? "" : "direct"), ctx);
}
function checkTimeline(pack, prompt) {
  assert.equal(promptSeconds(prompt), pack.duration);
  assert.equal(pack.durationSec, pack.duration);
  assert.equal(pack.scenes.at(-1).end, pack.duration);
  assert.equal(pack.scenes[0].start, 0);
  for (const [i, scene] of pack.scenes.entries()) {
    assert.ok(scene.end > scene.start);
    if (i) assert.equal(scene.start, pack.scenes[i - 1].end);
    assert.ok(prompt.includes(`${scene.start}–${scene.end} seconds`));
  }
  assert.deepEqual(readTimelineSpeech(prompt), pack.scenes.map(s => s.dialogue));
  assert.equal(validateWebReply(prompt, 30), prompt);
  assert.throws(() => validateWebReply(prompt, 15));
  assert.throws(() => validateWebReply(prompt.replace(`${pack.duration}-second`, "42-second"), 30));
  assert.deepEqual(reviewMasterPrompt(prompt), []);
  assert.ok(!reviewPack(pack, product, []).some(n => n.status === "fail"));
}
const pack = generate(rows);
const automatic = generate(rows, true);
assert.equal(automatic.scenes[0].dialogue, rows[0][0]);
assert.equal(automatic.scenes[1].dialogue, rows[1][0]);
assert.equal(automatic.openingOptions?.direct, undefined);
const prompt = renderMasterPrompt(pack);
checkTimeline(pack, prompt);
assert.ok(pack.duration < 30);
const audio = universalSections(prompt)[7];
assert.match(audio, /Southern Vietnamese/);
assert.doesNotMatch(audio, /calm voice note/);
assert.match(audio, /one continuous conversation/);
assert.doesNotMatch(audio, /Line \d+ —|breath|pause|leave a beat/iu);
const extra = [
  ["Nhìn gần hai bên nè, mỗi dải đều có một lời chúc năm mới, phía dưới là chùm tua rua đỏ.", "detail", "Red tassels hang below the greetings."],
  ["Các bác hay chụp hình cả nhà thì lựa mảng tường nào chừa được khoảng trống ở phía trước.", "explain", "The mounted set leaves standing room in front."],
  ["Mấy đứa nhỏ đứng hàng trước, người lớn đứng phía sau vẫn thấy được chữ Tết trên tường.", "reassure", "The central fan sits above the photo area."],
  ["Vậy là nhà mình có sẵn một góc chụp áo dài đầu năm cho cả nhà.", "benefit", "The wall display forms a finished photo backdrop."],
];
const longRows = [...rows.slice(0, -1), ...extra, rows.at(-1)];
const long = generate(longRows);
assert.ok(long.duration > 30 && countSpeech(long.voiceScript) > 130);
assert.equal(long.voiceScript, longRows.map(r => r[0]).join(" "));
assert.doesNotMatch(voiceFeedback(long.voiceScript, 30).notes.join(" "), /đọc gấp|Nên rút khoảng/);
checkTimeline(long, renderMasterPrompt(long));
const locked = structuredClone(pack);
const changed = structuredClone(pack);
for (const draft of [changed, locked]) {
  draft.scenes[2].dialogue = extra.map(r => r[0]).join(" ");
  syncSpeech(draft);
}
const edited = refreshUniversal(changed, replaceTimelineSpeech(prompt, changed.scenes.map(s => s.dialogue)));
assert.ok(changed.duration > 30);
checkTimeline(changed, edited);
const custom = replaceTimelineSpeech(prompt, locked.scenes.map(s => s.dialogue)).replace("0–", "Custom start –");
assert.ok(refreshUniversal(locked, custom).includes("Custom start –"));
assert.equal(locked.duration, pack.duration);

const oldRules = webInstructions(30, true) + "\nGiữ ánh sáng ban mai.";
assert.equal(apiSystemPrompt(oldRules, 30, true), "Giữ ánh sáng ban mai.");
for (const build of [buildGptWebPrompt, buildGptProjectPayload]) {
  const request = build({ duration: 30, product, systemPrompt: oldRules });
  assert.match(request, /Giữ ánh sáng ban mai/);
  assert.match(request, /Shorter and longer/);
  assert.match(request, /one continuous conversation/);
  assert.match(request, /Southern Vietnamese/);
  assert.doesNotMatch(request, /plus pauses|breath|delivery cue per line|delivery notes by line/iu);
  assert.doesNotMatch(request, /110–115|0 to 30 seconds|undefined|Create a complete 30-second/);
  assert.equal(request.split("Under VIDEO OBJECTIVE").length, 2);
  const short = build({ duration: 15, product, systemPrompt: oldRules });
  assert.match(short, /52–60/);
  assert.doesNotMatch(short, /Shorter and longer/);
}
assert.match(webRequest({ duration: 30, product, settings: {}, presenter: true }), /Shorter and longer/);
const retiredVoice = webInstructions(30).replace(
  "One warm, close Southern Vietnamese female voice speaking directly to one customer. Start immediately and deliver the quoted lines once in order as one continuous conversation. Keep the same voice and pace across Dialogue and Voiceover. Let speech flow across every picture cut, including the invitation. Timestamps guide the pictures only. Use natural inflection for emphasis and finish the final word clearly.",
  "Use the voice already set for this project. Do not change accent, gender, age, pitch or timbre. Start immediately and deliver the quoted lines once in order as one continuous conversation. Keep one speaker across Dialogue and Voiceover. Do not add a second narrator. Let speech flow across every picture cut, including the invitation. Timestamps guide the pictures only. Finish the final word clearly.",
);
assert.equal(adaptWebRules(retiredVoice, 30), webInstructions(30));
assert.match(adaptWebRules(retiredVoice, 30), /Southern Vietnamese/);
console.log("Flexible voice passed", { compact: pack.duration, long: long.duration, edited: changed.duration });
