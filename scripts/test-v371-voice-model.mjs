// v3.7.1: anti-spec-reading @linatran121 voiceover rules + gpt-6.2-sol default & one-time legacy migration.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDirectorPrompts, DIRECTOR_VOICE_RULES } from "../src/core/director-scenes.js";
import {
  DEFAULT_OPENAI_MODEL, MODEL_MIGRATION_FLAG, isLegacyDefaultModel, planModelMigration, migrateOpenAIModel,
} from "../src/core/openai-model.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => readFileSync(path.join(root, p), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

// 1. Director prompt carries the spoken-style rules, keeps the v3.7.0 clip/shot structure.
const sys = buildDirectorPrompts({ title: "Ấm siêu tốc 2.5L" }, { hasCharacter: true }).input[0].content[0].text;
ok(Array.isArray(DIRECTOR_VOICE_RULES) && DIRECTOR_VOICE_RULES.length >= 8, "voice rules exported");
ok(sys.includes("VOICEOVER WRITING") && sys.includes("Linh Ăn Vặt"), "director prompt has Linh Ăn Vặt voiceover rules");
for (const bad of ["Công suất một ngàn rưỡi oát", "hai lít rưỡi này với em nha", "Khung thép sơn tĩnh điện", "Chiếc bếp này rất hợp"]) {
  ok(sys.includes(bad), "banned spec-reading example present: " + bad);
}
for (const good of ["đun một phát đủ cả nhà uống từ sáng tới trưa", "bấm cái là sôi vù vù khỏi đứng chờ", "đế rời nhấc lên rót gọn ơ", "nhàn hẳn luôn á mấy bác", "ghim sẵn giỏ hàng góc trái"]) {
  ok(sys.includes(good), "spoken benefit example present: " + good);
}
ok(/SAI/.test(sys) && /ĐÚNG/.test(sys), "SAI vs ĐÚNG few-shot labels present");
ok(/TRANSLATE every spec/.test(sys), "spec-to-feeling translation rule present");
ok(/no fake price countdowns/.test(sys) && /no fake scarcity/.test(sys) && /100%/.test(sys), "TikTok Shop safety rules present");
for (const keep of ["GROK CLIPS", "VISUAL SHOTS", "3.8-4.2", "timeRange", "The item rests still throughout", "Product-first smartphone UGC"]) {
  ok(sys.includes(keep), "00:01 scene structure kept: " + keep);
}
ok(sys.indexOf("VOICEOVER WRITING") < sys.indexOf("Shot rules:"), "voice rules sit in the director instructions");

// 2. Model default + migration.
ok(DEFAULT_OPENAI_MODEL === "gpt-6.2-sol", "default model is gpt-6.2-sol");
ok(MODEL_MIGRATION_FLAG === "migratedModelTo62Sol", "migration flag name");
for (const legacy of ["", undefined, null, "gpt-5.4-mini", "gpt-5.4-mini-2026-03-17", "gpt-4o-mini"]) ok(isLegacyDefaultModel(legacy), "legacy: " + legacy);
for (const keep of ["gpt-6.2-sol", "gpt-6.2-astra", "gpt-5.4", "gpt-4.1", "gpt-4o"]) ok(!isLegacyDefaultModel(keep), "kept: " + keep);
let m = planModelMigration({ openaiModel: "gpt-5.4-mini" });
ok(m.model === "gpt-6.2-sol" && m.patch.openaiModel === "gpt-6.2-sol" && m.patch.migratedModelTo62Sol === true, "legacy gpt-5.4-mini upgrades once");
m = planModelMigration({});
ok(m.model === "gpt-6.2-sol" && m.patch.openaiModel === "gpt-6.2-sol", "empty model becomes gpt-6.2-sol");
m = planModelMigration({ openaiModel: "gpt-6.2-astra" });
ok(m.model === "gpt-6.2-astra" && !("openaiModel" in m.patch) && m.patch.migratedModelTo62Sol === true, "manual gpt-6.2-astra kept, flag set");
m = planModelMigration({ openaiModel: "gpt-5.4-mini", migratedModelTo62Sol: true });
ok(m.model === "gpt-5.4-mini" && Object.keys(m.patch).length === 0, "after migration a manual gpt-5.4-mini choice is respected");

function fakeStorage(data) {
  return {
    data,
    async get(keys) { const out = {}; for (const k of keys) if (k in this.data) out[k] = this.data[k]; return out; },
    async set(patch) { Object.assign(this.data, patch); },
  };
}
const st = fakeStorage({ openaiModel: "gpt-5.4-mini" });
ok((await migrateOpenAIModel(st)) === "gpt-6.2-sol" && st.data.openaiModel === "gpt-6.2-sol" && st.data.migratedModelTo62Sol === true, "storage migration upgrades saved gpt-5.4-mini");
st.data.openaiModel = "gpt-5.4";
ok((await migrateOpenAIModel(st)) === "gpt-5.4" && st.data.openaiModel === "gpt-5.4", "second run does not override later manual choice");

const bg = read("src/background.js");
ok(bg.includes('from "./core/openai-model.js"') && bg.includes("const storedModel = await migrateOpenAIModel();"), "background director call uses migrated model");
ok(read("src/panel/settings.js").includes("await migrateOpenAIModel()"), "settings panel migrates on load");
ok(JSON.parse(read("manifest.json")).version === "3.8.38" && JSON.parse(read("package.json")).version === "3.8.38", "version 3.8.38");
ok(read("CHANGELOG.md").includes("## 3.8.0") && read("CHANGELOG.md").includes("## 3.7.2"), "changelog keeps 3.7.2 and 3.8.0");

console.log("v3.7.1 voice style + model migration OK: " + checks + " checks");
