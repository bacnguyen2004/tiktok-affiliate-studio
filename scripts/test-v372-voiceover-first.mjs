// v3.7.2: voiceover first, then split clips by sentence (2-5 clips), fullVoiceover kept.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDirectorPrompts, parseAndNormalizeDirectorResponse, splitVoiceoverIntoClips, DIRECTOR_MAX_SCENES, DIRECTOR_VOICE_RULES,
} from "../src/core/director-scenes.js";
import { spokenSyllables, computeClipDurationSeconds } from "../src/core/grok-timing.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => readFileSync(path.join(root, p), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

const sys = buildDirectorPrompts({ title: "Ấm siêu tốc" }, { hasCharacter: true }).input[0].content[0].text;
ok(/VOICEOVER FIRST/.test(sys), "prompt says voiceover first");
ok(sys.indexOf("STEP 1 - WRITE THE FULL VOICEOVER FIRST") < sys.indexOf("STEP 2 - SPLIT") && sys.indexOf("STEP 2 - SPLIT") < sys.indexOf("STEP 3 - DESIGN THE VISUAL SHOTS"), "steps ordered: voiceover, split, shots");
ok(sys.includes('"fullVoiceover"'), "JSON shape includes fullVoiceover");
ok(/85-125 syllables/.test(sys) && /Do NOT cut the story short/.test(sys), "full natural length, no short stub");
ok(/natural sentence boundaries/.test(sys) && /up to 5/.test(sys) && /24-38 syllables/.test(sys), "split at sentence boundaries, up to 5 clips, 24-38 syllables");
ok(!/~15s: 2 Grok clips/.test(sys) && !/Target pacing guide/.test(sys) && !/2 to 4 separate video generations/.test(sys), "duration-first / clip-count-first table removed");
ok(sys.includes("The item rests still throughout") && sys.includes("Product-first smartphone UGC"), "00:01 product-first scene rules kept");
ok(sys.includes("VOICEOVER WRITING") && DIRECTOR_VOICE_RULES.length >= 8 && sys.includes("Công suất một ngàn rưỡi oát"), "v3.7.1 @linatran121 voiceover rules kept");
ok(DIRECTOR_MAX_SCENES === 5, "max clips is 5");

const vo = "Sáng nào cũng phải đun nước mấy lượt để pha trà pha cà phê hả các bác? Nhà đông người mà ấm nhỏ thì cứ đun đi đun lại phát mệt luôn á. Em đổi qua con ấm to này là nhàn hẳn luôn nha. Bấm cái là nước sôi vù vù, khỏi đứng chờ. Đun một phát đủ cả nhà uống từ sáng tới trưa luôn. Đế rời nhấc lên rót gọn ơ, không phải bê cả dây điện theo. Nhìn cái đèn là biết nước sôi hay chưa, dùng rất yên tâm. Với lại lau chùi cũng nhanh, để góc bếp nhìn gọn gàng lắm. Bác nào đang kiếm ấm bền đẹp thì em ghim sẵn giỏ hàng góc trái rồi, bấm xem thử nha.";
const parts = splitVoiceoverIntoClips(vo);
ok(parts.length >= 3 && parts.length <= 5, "long voiceover splits into 3-5 clips, got " + parts.length);
ok(parts.join(" ") === vo, "clips joined equal the full voiceover");
ok(parts.every((p) => /[.!?…]$/.test(p)), "every clip ends at a sentence boundary");
ok(parts.every((p) => spokenSyllables(p) <= 42), "clips stay near 24-38 syllables: " + parts.map(spokenSyllables));

// GPT returns fullVoiceover but clips that drop part of it -> re-split from fullVoiceover.
const r = parseAndNormalizeDirectorResponse(JSON.stringify({ fullVoiceover: vo, scenes: [{ dialogue: parts[0] }] }), {});
ok(r.ok && r.fullVoiceover === vo, "fullVoiceover preserved");
ok(r.scenes.length === parts.length && r.scenes.map((s) => s.dialogue).join(" ") === vo, "dropped clips rebuilt from fullVoiceover");
ok(r.scenes.every((s) => s.durationSec === computeClipDurationSeconds(spokenSyllables(s.dialogue))), "clip seconds computed from its syllables");

// fullVoiceover only, no scenes.
const only = parseAndNormalizeDirectorResponse(JSON.stringify({ fullVoiceover: vo }), {});
ok(only.ok && only.scenes.length >= 3 && only.scenes.map((s) => s.dialogue).join(" ") === vo, "fullVoiceover alone is split into clips");

// GPT split itself, 5 clips kept; fullVoiceover derived when missing.
const five = parseAndNormalizeDirectorResponse(JSON.stringify({ scenes: [1, 2, 3, 4, 5].map((i) => ({ dialogue: "Câu số " + i + " nói về món đồ này cho các bác nghe nha." })) }), {});
ok(five.ok && five.scenes.length === 5, "5 clips are kept");
ok(five.fullVoiceover === five.scenes.map((s) => s.dialogue).join(" "), "fullVoiceover derived by joining clips");
const good = parseAndNormalizeDirectorResponse(JSON.stringify({ fullVoiceover: vo, scenes: parts.map((dialogue) => ({ dialogue })) }), {});
ok(good.scenes.length === parts.length && good.scenes.map((s) => s.dialogue).join(" ") === vo, "GPT's own sentence split is kept");

const html = read("src/sidepanel.html");
ok(html.includes("Kịch bản bán hàng") && html.includes("Viết thoại + prompt Grok"), "Step 3 is the restored one-video writer");
ok(!html.includes("GPT viết trọn lời thoại bán hàng trước") && !html.includes("Grok dùng 7 cảnh quay sản phẩm"), "director hint removed");
ok(JSON.parse(read("manifest.json")).version === "3.8.38" && read("CHANGELOG.md").includes("## 3.8.38") && read("CHANGELOG.md").includes("## 3.8.33"), "version 3.8.38");
console.log("v3.7.2 voiceover-first director OK: " + checks + " checks");
