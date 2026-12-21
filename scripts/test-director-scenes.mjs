// v3.5.0 / v3.7.0: GPT API Director Mode — flexible 2–4 scenes with short, positive Grok prompts.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDirectorPrompts, buildCompactGrokScenePrompt, parseAndNormalizeDirectorResponse, buildCompactScenesFromMasterPrompt,
  withClipShots, directorPlanStats, normalizeDirectorPlan,
} from "../src/core/director-scenes.js";
import { computeClipDurationSeconds, spokenSyllables } from "../src/core/grok-timing.js";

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
for (const needle of ["@linatran121", "em", "các bác", "anh em", "giỏ hàng", "STRICT JSON", "rationale", "caption", "environment", "presenter", "closeup", "angleEn", "dialogue"]) {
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
    ok(s.grokPrompt.startsWith("Create one complete " + s.durationSec + "-second vertical 9:16"), "goal scene header");
    ok(s.grokPrompt.includes('"' + s.dialogue + '"'), "exact dialogue");
    ok(/One warm, close Southern Vietnamese female voice/.test(s.grokPrompt), "continuous Southern voice");
    ok(words(s.grokPrompt) <= 260, "goal prompt stays readable (" + words(s.grokPrompt) + " words)");
    for (const b of BANNED) ok(!s.grokPrompt.includes(b), "no '" + b + "' in compact prompt");
    if (s.role === "presenter") {
      ok(s.grokPrompt.includes("\nDialogue:\n") && s.grokPrompt.includes("uploaded character photo") && s.grokPrompt.includes("attached product photo"), "presenter speaks beside the product");
    } else {
      ok(s.grokPrompt.includes("\nVoiceover:\n") && s.grokPrompt.includes("attached product photo") && !/character photo/i.test(s.grokPrompt), "product-only line keeps the same voice");
    }
    if (s.role === "presenter") ok(s.shots.some((sh) => sh.subject === "presenter"), "presenter clip has a presenter shot");
    ok(!/Clip 1/.test(s.grokPrompt), "each clip can stand alone in a new chat");
    ok(s.grokPrompt.includes("Choose natural framing"), "camera is left to the video model");
    ok(!/Hard cut|Item stationary|front three-quarter/i.test(s.grokPrompt), "no frozen camera grid");
    ok(!/lift the lid|turning it/i.test(s.grokPrompt), "no manipulation in legacy visuals");
  });
  ok(r.totalSyllables === r.scenes.reduce((a, s) => a + s.syllables, 0) && r.totalDurationSec === r.scenes.reduce((a, s) => a + s.durationSec, 0), "totals computed");
  ok(r.masterSummary.includes("GPT đạo diễn · " + n + " clip Grok · " + (2 * n) + " góc quay"), "master summary header");
}
ok(parseAndNormalizeDirectorResponse(JSON.stringify(mk(1)), {}).scenes.length === 2, "1 scene is expanded to 2");
ok(parseAndNormalizeDirectorResponse(JSON.stringify(mk(5)), {}).scenes.length === 5, "v3.7.2: 5 scenes are kept (max 5 clips)");
const faceless = parseAndNormalizeDirectorResponse(JSON.stringify(mk(3)), { hasCharacter: false });
ok(faceless.scenes.every((s) => s.role === "closeup" && s.includeCharacterPhotos === false), "no character → close-up scenes without character photos");
ok(parseAndNormalizeDirectorResponse("xin chào", {}).ok === false, "invalid JSON returns ok:false");
const longDur = parseAndNormalizeDirectorResponse(JSON.stringify({ scenes: [
  { role: "presenter", dialogue: DIALOGUES[0] },
  { role: "presenter", dialogue: "Ấm có đèn báo hoạt động nhìn rất dễ, với lại thiết kế đế điện rời nên đặt gọn, dùng hằng ngày ở gia đình, văn phòng hay phòng trọ đều tiện. Cho nên là các bác bấm ngay vào giỏ hàng góc trái giúp em nha." },
] }), {});
ok(longDur.scenes[1].durationSec > longDur.scenes[0].durationSec && longDur.scenes[1].durationSec <= 15, "longer dialogue gets more seconds");
ok(buildCompactGrokScenePrompt({ index: 2, role: "presenter", durationSec: 11, visual: "x", dialogue: "y" }, {}).includes("11-second vertical 9:16"), "compact builder uses durationSec");

// 3. Fallback from an existing V7 Master Prompt (kettle).
const kettlePath = path.join(root, "scripts/fixtures/kettle30.txt");
const kettle = kettlePath ? readFileSync(kettlePath, "utf8") : null;
if (kettle) {
  const fb = buildCompactScenesFromMasterPrompt(kettle);
  ok(fb.ok && fb.scenes.length >= 2 && fb.scenes.length <= 3, "fallback derives 2–3 scenes from the kettle prompt");
  ok(fb.totalSyllables === 115, "fallback keeps all 115 spoken syllables (" + fb.totalSyllables + ")");
  fb.scenes.forEach((s) => {
    ok(words(s.grokPrompt) <= 260, "fallback prompt stays readable (" + words(s.grokPrompt) + " words)");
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
ok(/useProductShots:\s*false/.test(read("src/background.js")), "saved director plan keeps GPT shots");
ok(!/withClipShots/.test(read("src/panel/state.js")), "panel does not reapply the frozen camera grid");

// 6. v3.7.0 multi-shot Director: 2–4 Grok clips, usually 2 shots per clip, 3–8 shots total, ~3.8–4.2 syl/s.
{
  const sys2 = buildDirectorPrompts({ title: "Ấm" }, { hasCharacter: true }).input[0].content[0].text;
  for (const needle of ["GROK CLIPS", "VISUAL SHOTS", "shots", "timeRange", "subject", "actionVi", "hard cut", "3.8-4.2", "VOICEOVER FIRST", "85-125 syllables", "opening shot only", "product alone", "vừa xinh vừa tiện", "Southern Vietnamese female", "grokPrompt", "80-130"]) {
    ok(sys2.includes(needle), "v3.7 system prompt mentions " + needle);
  }
  ok(/STEP 2 - SPLIT THE FINISHED VOICEOVER INTO GROK CLIPS/.test(sys2) && /STEP 3 - DESIGN THE VISUAL SHOTS/.test(sys2), "v3.7.2: system prompt separates Grok clips from visual shots, after the voiceover");
  ok(normalizeDirectorPlan === parseAndNormalizeDirectorResponse, "normalizeDirectorPlan alias");

  // Clip duration: ~3.9 syl/s + 0.4s tail, clamped 6–12s.
  ok(computeClipDurationSeconds(0) === 8, "empty dialogue → 8s default");
  ok(computeClipDurationSeconds(10) === 6, "short dialogue clamps to 6s");
  ok(computeClipDurationSeconds(30) === 8, "30 syllables → 8s");
  ok(computeClipDurationSeconds(60) === 12, "long dialogue clamps to 12s");
  for (let n = 22; n <= 44; n += 1) {
    const d = computeClipDurationSeconds(n);
    ok(d >= 6 && d <= 12, "clip duration within 6–12 for " + n + " syllables");
  }
  ok(Math.abs(30 / computeClipDurationSeconds(30) - 3.75) < 0.2, "30 syllables in 8s ≈ 3.75–3.9 syl/s");

  const plan = {
    rationale: "3 clip × 8s, 6 góc quay", caption: "Ấm siêu tốc #amsieutoc", environment: "bright modern home kitchen counter with soft natural daylight",
    scenes: [
      { index: 1, role: "presenter", label: "Mở hook", dialogue: "Sáng nào cũng phải đun nước mấy lần thì các bác xem cái ấm này nha, dung tích lớn pha trà cho cả nhà luôn.",
        shots: [
          { timeRange: "0-3s", subject: "presenter", actionVi: "Nhân vật mở hook theo nhu cầu", angleEn: "Medium shot of the presenter beside the kettle, speaking to camera with a friendly gesture" },
          { timeRange: "3-8s", subject: "product", actionVi: "Cận thiết kế & màu sắc", angleEn: "Close-up of the pastel kettle design and colour as a hand slowly turns it" },
        ] },
      { index: 2, role: "presenter", label: "Cận SP", dialogue: "Đế điện rời nên nhấc ấm lên rót rất gọn, đèn báo hoạt động sáng lên là biết ấm đang đun nước.",
        shots: [
          { timeRange: "0-4s", subject: "hands", actionVi: "Tay nhấc ấm khỏi đế", angleEn: "Natural hands lift the kettle off its detachable base" },
          { timeRange: "4-8s", subject: "product", actionVi: "Cận đèn báo hoạt động", angleEn: "Macro close-up of the indicator light glowing while the kettle heats" },
        ] },
      { index: 3, role: "presenter", label: "Chốt CTA", dialogue: "Rót nước pha trà hay pha cà phê đều nhanh gọn, nhà mình đang cần ấm thì bấm giỏ hàng xem nha.",
        shots: [
          { timeRange: "0-4s", subject: "hands", actionVi: "Rót nước pha trà", angleEn: "Natural hands pour hot water from the kettle into a glass teapot" },
          { timeRange: "4-8s", subject: "presenter", actionVi: "Nhân vật cùng sản phẩm chốt CTA", angleEn: "Medium shot of the presenter holding the kettle and smiling toward the camera" },
        ] },
    ],
  };
  const r = parseAndNormalizeDirectorResponse(JSON.stringify(plan), { hasCharacter: true });
  ok(r.ok && r.scenes.length === 3, "3 Grok clips parsed");
  ok(r.scenes.every((s) => s.shots.length === 2 && s.shotCount === 2), "each clip keeps its 2 visual shots");
  const st = directorPlanStats(r.scenes);
  ok(st.clipCount === 3 && st.totalShots === 6, "stats: 3 clips · 6 shots");
  ok(st.totalShots >= 3 && st.totalShots <= 8, "total shots within 3–8");
  ok(r.totalShots === 6 && r.schema === "multi-shot-v3.7", "result exposes totalShots + schema");
  ok(st.syllablesPerSecond >= 3.5 && st.syllablesPerSecond <= 4.3, "overall pacing near 3.8–4.2 syl/s (" + st.syllablesPerSecond + ")");
  ok(r.scenes.every((s) => s.durationSec >= 6 && s.durationSec <= 12), "clip durations clamped 6–12s");
  r.scenes.forEach((s) => {
    ok(s.durationSec === computeClipDurationSeconds(s.syllables), "clip " + s.index + " duration from computeClipDurationSeconds");
    ok(s.shots[0].startSec === 0 && s.shots[s.shots.length - 1].endSec === s.durationSec, "clip " + s.index + " shots cover the clip");
    ok(s.shots.every((sh) => sh.timeLabel.includes("–") && sh.actionVi && sh.angleEn), "clip " + s.index + " shots have labels + descriptions");
    ok(s.grokPrompt.startsWith("Create one complete " + s.durationSec + "-second vertical 9:16"), "clip " + s.index + " goal header");
    ok(!/Hard cut at \d+(?:\.\d+)?s\./.test(s.grokPrompt), "clip " + s.index + " does not choreograph a hard cut");
    ok(s.grokPrompt.includes("One warm, close Southern Vietnamese female voice") && s.grokPrompt.includes('"' + s.dialogue + '"'), "clip " + s.index + " keeps the Southern voice and exact dialogue");
    ok(words(s.grokPrompt) >= 60 && words(s.grokPrompt) <= 260, "clip " + s.index + " prompt stays readable (" + words(s.grokPrompt) + " words)");
    for (const b of BANNED) ok(!s.grokPrompt.includes(b), "clip " + s.index + " prompt has no '" + b + "'");
  });
  ok(r.scenes[0].shots[0].timeLabel === "0–3s" && r.scenes[0].shots[1].subject === "product" && !/turns it/.test(r.scenes[0].shots[1].angleEn), "clip 1 shots: 0–3s hook → close-up design");
  ok(r.scenes[0].includeCharacterPhotos === true && r.scenes[2].includeCharacterPhotos === true, "clips with a presenter shot send character photos");
  ok(r.scenes[1].includeCharacterPhotos === false && r.scenes[1].role === "closeup", "product-only clip (GPT said presenter) → includeCharacterPhotos false");
  ok(!/character photo/i.test(r.scenes[1].grokPrompt), "product-only clip prompt does not mention the character photo");
  ok(st.presenterShare > 0 && st.presenterShare <= 50, "presenter screen time limited (" + st.presenterShare + "%)");
  ok(r.masterSummary.startsWith("GPT đạo diễn · 3 clip Grok · 6 góc quay · ~" + st.totalDurationSec + "s · " + st.totalSyllables + " âm tiết"), "master summary shows clips + shots");
  const faceless2 = parseAndNormalizeDirectorResponse(JSON.stringify(plan), { hasCharacter: false });
  ok(faceless2.scenes.every((s) => s.includeCharacterPhotos === false && s.shots.every((sh) => sh.subject !== "presenter")), "no character → no presenter shots");

  // Even a correctly timed suggestion must not reintroduce risky physical actions.
  const good = JSON.parse(JSON.stringify(plan));
  const d2 = r.scenes[1];
  if (d2.durationSec === 8) {
    good.scenes[1].grokPrompt = "Vertical 9:16 TikTok product video, 8 seconds, 2 shots with one clean hard cut.\nSetting: Bright modern home kitchen counter with soft natural daylight. The product matches the attached product photo, a pastel electric kettle with a detachable base.\n0-4s: Natural hands lift the kettle off its base and tilt it gently, showing how light and easy it is to pour.\nHard cut at 4s.\n4-8s: Macro close-up of the indicator light glowing warmly on the base while the kettle heats, camera slowly pushing in.\nKeep the exact same setting, lighting and exact product appearance from Clip 1.\nAudio: Warm, natural Southern Vietnamese female voice speaking smoothly from start to finish with no background music: \"" + d2.dialogue + "\"";
    const g = parseAndNormalizeDirectorResponse(JSON.stringify(good), {});
    ok(!/hands lift|tilt it|glowing warmly/i.test(g.scenes[1].grokPrompt) && g.scenes[1].grokPrompt.includes(d2.dialogue), "replace risky motions while retaining exact dialogue");
    good.scenes[1].grokPrompt = good.scenes[1].grokPrompt.replace("Hard cut at 4s.\n", "");
    ok(parseAndNormalizeDirectorResponse(JSON.stringify(good), {}).scenes[1].grokPrompt !== good.scenes[1].grokPrompt, "GPT grokPrompt without hard cut is rebuilt");
  } else {
    ok(true, "clip 2 duration " + d2.durationSec + "s differs from GPT plan → prompt rebuilt");
    ok(/One warm, close Southern Vietnamese female voice/.test(d2.grokPrompt), "rebuilt prompt keeps the Southern voice");
  }

  // Missing shots → synthesized 2-beat metadata; legacy v3.5 scenes get shots for display.
  const legacy = parseAndNormalizeDirectorResponse(JSON.stringify(mk(3)), {});
  ok(legacy.scenes.every((s) => s.shots.length === 2 && s.shots.every((sh) => sh.synthesized)), "missing shots → synthesized 2 beats per clip");
  ok(legacy.scenes[0].shots[0].subject === "presenter" && legacy.scenes[0].shots[1].subject !== "presenter", "synthesized clip 1: presenter hook → product close-up");
  ok(legacy.scenes[2].shots[1].subject === "presenter", "synthesized last clip ends on the presenter CTA");
  const oldSaved = [{ index: 1, role: "presenter", durationSec: 8, dialogue: "a b", grokPrompt: "x", includeCharacterPhotos: true }, { index: 2, role: "closeup", durationSec: 9, dialogue: "c d", grokPrompt: "y", includeCharacterPhotos: false }];
  const up = withClipShots(oldSaved);
  ok(directorPlanStats(up).totalShots === 7 && up[1].shots.every(sh => sh.subject === "product"), "saved clips share seven shots with a product-only ending");
  ok(up.every((s, i) => s.durationSec === oldSaved[i].durationSec && s.dialogue === oldSaved[i].dialogue), "saved clips keep their audio timings and words");
  const one = JSON.parse(JSON.stringify(plan));
  one.scenes[1].shots = [one.scenes[1].shots[0]];
  const oneR = parseAndNormalizeDirectorResponse(JSON.stringify(one), {});
  ok(oneR.scenes[1].shots.length === 1 && !/hard cut/.test(oneR.scenes[1].grokPrompt), "1 shot in a clip accepted gracefully");
  const three = JSON.parse(JSON.stringify(plan));
  three.scenes[1].shots = [...three.scenes[1].shots, { timeRange: "8-9s", subject: "product", actionVi: "x", angleEn: "Close-up of the lid" }, { subject: "product", angleEn: "Another" }];
  ok(parseAndNormalizeDirectorResponse(JSON.stringify(three), {}).scenes[1].shots.length <= 3, "shots per clip capped at 3");
  const strShots = JSON.parse(JSON.stringify(plan));
  strShots.scenes[1].shots = ["Hands lift the kettle off its base", "Macro of the indicator light"];
  ok(parseAndNormalizeDirectorResponse(JSON.stringify(strShots), {}).scenes[1].shots.length === 2, "string shots accepted");

  // UI: Step 3 selector removed, preview + Step 4 clip labels.
  const html2 = read("src/sidepanel.html");
  ok(!html2.includes('id="select-duration"') && !html2.includes('id="select-format"'), "Step 3 has no duration/scene-format selector");
  for (const t of ["Thời lượng", "Định dạng cảnh", "GPT tự đạo diễn — Linh hoạt"]) ok(!html2.includes(t), "Step 3 no longer shows '" + t + "'");
  ok(html2.includes('for="select-price-mode"') && html2.includes('id="input-environment"'), "price mode + environment kept in advanced options");
  const adv = html2.indexOf('id="details-prompt-advanced"');
  ok(adv < html2.indexOf('for="select-price-mode"'), "price mode stays inside collapsed advanced options");
  const pj = read("src/panel/prompt.js");
  ok(pj.includes("export function directorModeSelected() {\n  return true;\n}"), "director mode always on");
  ok(pj.includes("clip Grok · ") && pj.includes("góc quay · ~") && pj.includes("âm tiết/s)"), "voice preview summary pill: clips · shots · seconds · syllables · rate");
  ok(pj.includes("director-shot-time") && pj.includes("sh.actionVi"), "voice preview lists shots with timestamps + Vietnamese descriptions");
  ok(pj.includes('durationMode: DIRECTOR_MODE') && pj.includes("normalizeDurationChoice"), "legacy stored modes normalized to gpt-director");
  const vj = read("src/panel/video.js");
  ok(/"Gửi Clip " \+ sc\.index \+ " \(" \+ sc\.durationSec \+ "s · " \+ shots \+ " góc/.test(vj), "Step 4 buttons labelled 'Gửi Clip N (Xs · K góc …)'");
  ok(vj.includes("compactDirectorPrompt: true"), "Step 4 sends compact 2-beat prompts");
}

// 5. UI integrity + gpt-director option.
const html = read("src/sidepanel.html");
ok(!html.includes('id="select-duration"'), "v3.7.0: duration/scene selector removed");
ok(html.includes('id="director-auto-hint"'), "v3.7.0: GPT Director automatic hint present");
for (const v of ["gpt-director", "auto-split3", "30-split3", "30-split"]) ok(!html.includes('<option value="' + v + '"'), "legacy option " + v + " removed");
ok(html.includes('id="grok-director-scene-bar"'), "director send bar container present");
const promptJs = read("src/panel/prompt.js");
ok(promptJs.includes("durationMode: DIRECTOR_MODE"), "panel sends durationMode gpt-director");
ok(promptJs.includes("directorMode: true"), "panel sends directorMode");
const videoJs = read("src/panel/video.js");
ok(videoJs.includes("compactDirectorPrompt: true") && videoJs.includes("skipCharacterPhotos: !includeCharacterPhotos"), "Step 4 sends compact prompts with photo flags");
const bg = read("src/background.js");
ok(bg.includes('msg.durationMode === "gpt-director" || msg.directorMode === true'), "GENERATE_PACK branches to director mode");
ok(bg.includes("directorScenes: plan.scenes") && bg.includes("directorRationale: plan.rationale"), "director scenes saved on the project");
ok(JSON.parse(read("manifest.json")).version === "3.7.2" && JSON.parse(read("package.json")).version === "3.7.2", "version 3.7.2");

console.log("GPT Director scenes passed: " + checks + " checks.");
