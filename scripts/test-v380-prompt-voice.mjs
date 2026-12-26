// v3.8.0 follow-up: compact Step 3 UI (collapsed "Tùy chỉnh kịch bản & API") + @linatran121 spoken rules in the v3.8.0 voiceover writer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildNarrationRequest } from "../src/core/content-engine.js";
import { buildDirectorPrompts } from "../src/core/director-scenes.js";
import { LINATRAN_SPOKEN_RULES, OPENINGS } from "../src/core/sales-voice.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => readFileSync(path.join(root, p), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

// Voice rules reach the actual v3.8.0 writer request.
const req = JSON.stringify(buildNarrationRequest({ model: "gpt-6.2-sol", product: { title: "Bếp nướng BBQ gấp gọn" }, settings: {} }));
ok(typeof LINATRAN_SPOKEN_RULES === "string" && LINATRAN_SPOKEN_RULES.includes("GIỌNG LINH ĂN VẶT"), "rules exported");
ok(req.includes("GIỌNG LINH ĂN VẶT"), "writer request carries Linh Ăn Vặt rules");
for (const bad of ["các bác xem chiếc bếp này nha", "Thân bếp bằng thép sơn tĩnh điện, giúp hạn chế rỉ sét", "xem giá giúp em nha", "để đỡ chiếm chỗ", "dễ đấy ạ"]) {
  ok(req.includes(bad), "banned CSKH/catalogue example in writer: " + bad);
}
for (const good of ["nhìn con bếp gấp gọn này mê liền á", "khung dày dặn chắc nịch, nướng xong chùi cái là sạch bong", "gấp lại nhỏ xíu bằng cái hộp", "đều chiến tuốt", "em ghim sẵn giỏ hàng góc trái rồi, bấm xem liền nha"]) {
  ok(req.includes(good), "spoken example in writer: " + good);
}
ok(req.includes("Nguyên bộ năm cái khăn tắm này mà chưa tới một trăm ngàn") && req.includes("Không chuyển khăn") && req.includes("Không chép khuôn giá"), "gold rhythm example is the towel VO");
ok(/không chép các thói quen không an toàn/.test(req) && /kẻo hết/.test(req), "TikTok Shop safety kept");
ok(!/tư vấn cho một khách/.test(req) && /Linh Ăn Vặt/.test(OPENINGS.auto), "auto opening no longer says 'tư vấn cho một khách'");
ok(JSON.stringify(buildDirectorPrompts({}, {})).includes("GIỌNG LINH ĂN VẶT"), "director prompt aligned");

// Compact Step 3 UI, all IDs preserved.
const html = read("src/sidepanel.html");
const drawerStart = html.indexOf('<details id="prompt-advanced-drawer"');
const drawerEnd = html.indexOf('<div class="card" id="voice-draft"');
ok(drawerStart > 0 && !/<details id="prompt-advanced-drawer"[^>]*\sopen/.test(html), "advanced drawer exists and is closed by default");
const cta = html.indexOf('id="btn-generate-pack"');
ok(cta > 0 && cta < drawerStart, "generate button sits above the collapsed drawer");
ok(html.indexOf('id="style-options"') < cta && html.indexOf('data-sec="15"') < cta, "duration and style toggles sit above the generate button");
for (const id of ["gen-sku", "gen-price", "gen-character-pick", "hook-options", "voice-style", "voice-samples", "video-environment", "writer-photos", "prompt-channel", "gpt-key-prompt", "gpt-model-prompt", "btn-write-only", "api-inspector", "prompt-channel-web", "voice-script", "copy-voice", "voice-help", "to-video"]) {
  const at = html.indexOf('id="' + id + '"');
  ok(at > drawerStart && at < drawerEnd || ["voice-script", "copy-voice", "voice-help", "to-video"].includes(id) && at > drawerEnd, id + " placed correctly");
}
ok(!/như đang tư vấn cho khách/.test(html) && !/tư vấn cho một khách/.test(html), "no CSKH 'tư vấn' wording in Step 3");
ok(!/<span>[1-4]<\/span>(Sản phẩm &amp; giá|Thiết lập video|Cách mở đầu|Cách tạo prompt)/.test(html), "numbered setup cards removed");
ok(JSON.parse(read("manifest.json")).version === "3.8.38", "version 3.8.38");
console.log("v3.8.0 compact prompt UI + Linh Ăn Vặt writer rules OK: " + checks + " checks");
