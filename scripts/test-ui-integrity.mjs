import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

// 1. Validate manifest.json
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8"));
assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.equal(manifest.version, "3.8.38", "version must be 3.8.38");
assert.equal(manifest.background?.type, "module", "service worker must be ES module");
assert.ok(existsSync(path.join(root, manifest.background.service_worker)), "service worker exists");
assert.ok(existsSync(path.join(root, manifest.side_panel.default_path)), "sidepanel html exists");

for (const iconPath of Object.values(manifest.icons || {})) {
  assert.ok(existsSync(path.join(root, iconPath)), `icon exists: ${iconPath}`);
}
for (const cs of manifest.content_scripts || []) {
  for (const jsPath of cs.js || []) {
    assert.ok(existsSync(path.join(root, jsPath)), `content script exists: ${jsPath}`);
  }
}

// 2. Parse all id="..." in src/sidepanel.html
const html = readFileSync(path.join(root, "src/sidepanel.html"), "utf8");
const htmlIds = new Set();
for (const m of html.matchAll(/\bid=["']([^"']+)["']/g)) {
  htmlIds.add(m[1]);
}
assert.ok(htmlIds.size >= 40, `sidepanel.html should define rich UI controls (found ${htmlIds.size})`);
assert.ok(htmlIds.has("btn-open-tiktok-shop"), "Step 1 opens TikTok Shop web");

// 3. Scan src/sidepanel.js and src/panel/*.js for DOM ID lookups & forbidden showTab
const panelFiles = [
  path.join(root, "src/sidepanel.js"),
  ...readdirSync(path.join(root, "src/panel"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => path.join(root, "src/panel", f)),
];

const missingIds = [];
for (const file of panelFiles) {
  const code = readFileSync(file, "utf8");
  const rel = path.relative(root, file);

  assert.doesNotMatch(code, /\bshowTab\s*\(/, `${rel} must not call undefined showTab()`);

  for (const m of code.matchAll(/(?:\$|getElementById)\(\s*["']#?([a-zA-Z0-9_-]+)["']\s*\)/g)) {
    const id = m[1];
    if (!htmlIds.has(id)) {
      missingIds.push(`${rel}: #${id}`);
    }
  }
}
assert.deepEqual(missingIds, [], `Missing DOM IDs referenced in panel JS: ${missingIds.join(", ")}`);

// 3b. Restored sales-script page: one generate button, one master prompt, no duplicate ids.
{
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
  for (const id of ["btn-generate-pack", "master-prompt", "voice-script", "gen-results"]) {
    assert.equal(ids.filter((x) => x === id).length, 1, "expected exactly one #" + id);
  }
  assert.ok(html.includes("Kịch bản bán hàng"), "restored prompt heading");
  assert.ok(/không cần tick tay/i.test(html) && html.includes("góc SP thật"), "Step 2 sends remaining real product angles");
  assert.ok(!html.includes('id="director-auto-hint"'), "director hint is gone");
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(dup, [], "duplicate HTML IDs: " + dup.join(", "));
}

// 4. Walk all .js and .mjs files, run node --check and verify no hardcoded API keys
function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git" || entry === "exports") continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (entry.endsWith(".js") || entry.endsWith(".mjs")) out.push(full);
  }
  return out;
}

const allJs = walk(root);
assert.ok(allJs.length >= 30, "expected full modular codebase");
for (const file of allJs) {
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  const text = readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  assert.doesNotMatch(text, /sk-proj-[A-Za-z0-9_-]{20,}/, `Hardcoded OpenAI key detected in ${rel}`);
}

console.log(`UI & repo integrity passed: manifest v${manifest.version}, ${htmlIds.size} HTML IDs, 0 missing IDs, ${allJs.length} JS/MJS syntax-checked.`);
