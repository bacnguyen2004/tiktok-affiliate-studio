// v3.5.0: GPT API Director Mode — flexible 2–4 scenes with short, positive Grok prompts.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDirectorPrompts, buildCompactGrokScenePrompt, parseAndNormalizeDirectorResponse, buildCompactScenesFromMasterPrompt,
} from "../src/core/director-scenes.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => readFileSync(path.join(root, p), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };
const words = (t) => String(t).split(/\s+/).filter(Boolean).length;
const FENCE = String.fromCharCode(96).repeat(3);

// 1. Director request: safe @linatran121 voice + flexible 2–4 scene JSON schema.
const req = buildDirectorPrompts({ title: "Ấm siêu tốc 2.5L", descriptionRaw: "Dung tích 2,5 lít" }, {
  model: "gpt-6.2-sol", images: [{ dataUrl: "data:image/png;base64,AAAA" }, { url: "https://x/y.jpg" }], hasCharacter: true,
});
const sys = req.input[0].content[0].text;
ok(req.model === "gpt-6.2-sol", "director request uses the configured model");
for (const needle of ["@linatran121", "em", "các bác", "anh em", "giỏ hàng", "STRICT JSON", "rationale", "caption", "environment", "presenter", "closeup", "visual", "dialogue", "20-42 syllables", "2, 3, or 4 scenes"]) {
  ok(sys.includes(needle), "system prompt mentions " + needle);
}
ok(/countdown/i.test(sys) && /scarcity/i.test(sys) && /free-shipping/i.test(sys) && /SKU or model codes/i.test(sys), "system prompt carries TikTok Shop compliance rules");
ok(/positive filmmaking language/i.test(sys), "system prompt asks for positive visuals");
const userParts = req.input[1].content;
ok(userParts[0].type === "input_text" && userParts[0].text.includes("Ấm siêu tốc"), "user prompt carries product facts");
ok(userParts.filter((p) => p.type === "input_image").length === 2, "product photos are sent when enabled");
ok(buildDirectorPrompts({}, { images: [{ url: "https://x" }], sendImages: false }).input[1].content.every((p) => p.type !== "input_image"), "no photos when sending images is off");
ok(/closeup/.test(buildDirectorPrompts({}, { hasCharacter: false }).input[0].content[0].text), "faceless projects plan close-up scenes");

// 2. Parse 2, 3, 4 scenes, fences, trailing commas, clamps.
const DIALOGUES = [
  "Các bác khoan lướt nhé, nhà nào hay cần nước nóng để pha trà thì xem em này đã.",
  "Ấm có dung tích hai lít rưỡi, một lần đun đủ dùng cho cả nhà luôn.",
  "Ấm có đèn báo hoạt động nhìn rất dễ, đế điện rời đặt gọn gàng.",
  "Các bác bấm ngay vào giỏ hàng góc trái giúp em nha.",
  "Nắp ấm mở nhẹ nhàng, rót nước ra cũng rất êm tay.",
];
const mk = (n) => ({
  rationale: "Sản phẩm có nhiều điểm nổi bật nên chia " + n + " cảnh",
  caption: "Ấm siêu tốc tiện lợi cho cả nhà #amsieutoc #giadung #tiktokshop",
  environment: "bright modern home kitchen counter with soft natural daylight",
  scenes: Array.from({ length: n }, (_, i) => ({
    index: i + 1,
    role: i % 2 ? "closeup" : "presenter",
    label: ["Mở hook", "Cận SP", "Lợi ích", "Chốt CTA", "Chi tiết"][i],
    visual: i % 2
      ? "Close-up of the kettle on the counter while natural hands gently lift the lid to show the wide opening"
      : "Medium shot of the presenter smiling beside the kettle on the counter, gently turning it to show the water window",
    dialogue: DIALOGUES[i],
  })),
});
const BANNED = ["ESSENTIAL REQUIREMENTS", "NO disembodied hands", "NO dangling", "3 to 4 clean shots", "NEVER", "avoid"];
for (const n of [2, 3, 4]) {
  let raw = JSON.stringify(mk(n), null, 2);
  if (n === 3) raw = FENCE + "json\n" + raw.replace(/\n\}\s*$/, ",\n}") + "\n" + FENCE;
  const r = parseAndNormalizeDirectorResponse(raw, { productName: "Ấm", hasCharacter: true });
  ok(r.ok && r.scenes.length === n, n + " scenes parsed" + (n === 3 ? " from fenced JSON with trailing comma" : ""));
  ok(r.rationale.includes("chia") && r.caption.includes("#amsieutoc") && /^Bright modern/.test(r.environment), n + " scenes keep rationale, caption, environment");
  r.scenes.forEach((s, i) => {
    ok(s.index === i + 1, "scene index " + (i + 1));
    ok(s.durationSec >= 6 && s.durationSec <= 15, "durationSec within 6–15");
    ok(s.syllables > 0, "syllables computed");
    ok(s.includeCharacterPhotos === (s.role === "presenter"), "includeCharacterPhotos follows role for " + s.role);
    ok(s.grokPrompt.startsWith("Vertical 9:16 TikTok product video, " + s.durationSec + " seconds, single continuous shot."), "line 1 with duration");
    ok(s.grokPrompt.includes('Audio: Warm, natural Southern Vietnamese female voice speaking smoothly from start to finish with no background music: "' + s.dialogue + '"'), "audio line with dialogue");
    ok(words(s.grokPrompt) <= 130, "compact prompt ≤ 130 words (" + words(s.grokPrompt) + ")");
    for (const b of BANNED) ok(!s.grokPrompt.includes(b), "no '" + b + "' in compact prompt");
    if (s.role === "presenter") ok(s.grokPrompt.includes("uploaded character photo") && s.grokPrompt.includes("attached product photo"), "presenter references character + product photos");
    else ok(s.grokPrompt.includes("Tight close-up of the product") && s.grokPrompt.includes("natural hands only") && s.grokPrompt.includes("voiceover"), "close-up is hands-only voiceover");
    if (i === 0) ok(!s.grokPrompt.includes("from Scene 1"), "scene 1 has no continuity line");
    else ok(s.grokPrompt.includes("exact product appearance from Scene 1."), "scene " + (i + 1) + " keeps continuity");
    if (i > 0 && s.role === "presenter") ok(s.grokPrompt.includes("exact same presenter and outfit"), "presenter continuity keeps presenter and outfit");
  });
  ok(r.totalSyllables === r.scenes.reduce((a, s) => a + s.syllables, 0) && r.totalDurationSec === r.scenes.reduce((a, s) => a + s.durationSec, 0), "totals computed");
  ok(r.masterSummary.includes("GPT đạo diễn " + n + " cảnh"), "master summary header");
}
ok(parseAndNormalizeDirectorResponse(JSON.stringify(mk(1)), {}).scenes.length === 2, "1 scene is expanded to 2");
ok(parseAndNormalizeDirectorResponse(JSON.stringify(mk(5)), {}).scenes.length === 4, "5 scenes are merged down to 4");
const faceless = parseAndNormalizeDirectorResponse(JSON.stringify(mk(3)), { hasCharacter: false });
ok(faceless.scenes.every((s) => s.role === "closeup" && s.includeCharacterPhotos === false), "no character → close-up scenes without character photos");
ok(parseAndNormalizeDirectorResponse("xin chào", {}).ok === false, "invalid JSON returns ok:false");
const longDur = parseAndNormalizeDirectorResponse(JSON.stringify({ scenes: [
  { role: "presenter", dialogue: DIALOGUES[0] },
  { role: "presenter", dialogue: "Ấm có đèn báo hoạt động nhìn rất dễ, với lại thiết kế đế điện rời nên đặt gọn, dùng hằng ngày ở gia đình, văn phòng hay phòng trọ đều tiện. Cho nên là các bác bấm ngay vào giỏ hàng góc trái giúp em nha." },
] }), {});
ok(longDur.scenes[1].durationSec > longDur.scenes[0].durationSec && longDur.scenes[1].durationSec <= 15, "longer dialogue gets more seconds");
ok(buildCompactGrokScenePrompt({ index: 2, role: "presenter", durationSec: 11, visual: "x", dialogue: "y" }, {}).includes("11 seconds"), "compact builder uses durationSec");

// 3. Fallback from an existing V7 Master Prompt (kettle).
const kettlePath = path.join(root, "scripts/fixtures/kettle30.txt");
const kettle = kettlePath ? readFileSync(kettlePath, "utf8") : null;
if (kettle) {
  const fb = buildCompactScenesFromMasterPrompt(kettle);
  ok(fb.ok && fb.scenes.length >= 2 && fb.scenes.length <= 3, "fallback derives 2–3 scenes from the kettle prompt");
  ok(fb.totalSyllables === 115, "fallback keeps all 115 spoken syllables (" + fb.totalSyllables + ")");
  fb.scenes.forEach((s) => {
    ok(words(s.grokPrompt) <= 130, "fallback prompt concise (" + words(s.grokPrompt) + ")");
    ok(s.durationSec >= 6 && s.durationSec <= 15, "fallback duration 6–15");
    ok(s.includeCharacterPhotos === (s.role === "presenter"), "fallback includeCharacterPhotos follows role");
    for (const b of BANNED) ok(!s.grokPrompt.includes(b), "fallback has no '" + b + "'");
    ok(!/[\u00C0-\u1EF9]/.test(s.visual), "fallback visual has no leftover Vietnamese dialogue");
  });
  ok(fb.scenes[0].role === "presenter" && fb.scenes[fb.scenes.length - 1].role === "presenter", "fallback opens and closes with the presenter");
}

// 4. grok.js sends compact director prompts verbatim, and respects the character-photo skip.
const grok = read("src/background/grok.js");
ok(/msg\.compactDirectorPrompt === true && !!override/.test(grok), "grok.js detects compactDirectorPrompt");
ok(/if \(!compactDirector\) promptText = applyVideoQualityRules\(promptText\);/.test(grok), "quality rules skipped for compact prompts");
ok(/const fitted = compactDirector \? promptText : fitGrokDuration/.test(grok), "duration fit skipped for compact prompts");
ok(/if \(msg\.compactDirectorPrompt === true && override\) promptText = beforeCharacterRepair;/.test(grok), "character repair undone for compact prompts");
ok(/msg\.skipCharacterPhotos === true \|\| msg\.includeCharacterPhotos === false/.test(grok), "skipCharacterPhotos still honoured");

// 5. UI integrity + gpt-director option.
const html = read("src/sidepanel.html");
ok(/<option value="gpt-director">GPT tự đạo diễn — Linh hoạt 2–4 cảnh \(Khuyên dùng\)<\/option>/.test(html), "gpt-director option present");
ok(html.indexOf('value="gpt-director"') < html.indexOf('value="auto-split3"'), "gpt-director is the top option");
for (const v of ["auto-split3", "30-split3", "30-split", "30", "15"]) ok(html.includes('<option value="' + v + '"'), "option " + v + " kept");
ok(html.includes('id="grok-director-scene-bar"'), "director send bar container present");
const promptJs = read("src/panel/prompt.js");
ok(promptJs.includes('durationMode: $("select-duration")?.value'), "panel sends durationMode");
ok(promptJs.includes("directorMode: directorModeSelected()"), "panel sends directorMode");
const videoJs = read("src/panel/video.js");
ok(videoJs.includes("compactDirectorPrompt: true") && videoJs.includes("skipCharacterPhotos: !includeCharacterPhotos"), "Step 4 sends compact prompts with photo flags");
const bg = read("src/background.js");
ok(bg.includes('msg.durationMode === "gpt-director" || msg.directorMode === true'), "GENERATE_PACK branches to director mode");
ok(bg.includes("directorScenes: plan.scenes") && bg.includes("directorRationale: plan.rationale"), "director scenes saved on the project");
ok(JSON.parse(read("manifest.json")).version === "3.5.0" && JSON.parse(read("package.json")).version === "3.5.0", "version 3.5.0");

console.log("GPT Director scenes passed: " + checks + " checks.");
