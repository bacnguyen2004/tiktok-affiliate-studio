import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

// 1. Validate manifest.json
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8"));
assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
assert.equal(manifest.version, "3.1.1", "version must be 3.1.1");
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

// 5. Named imports must exist. A missing export kills the MV3 service worker
// before the toolbar icon can open the side panel.
function exportedNames(text) {
  const names = new Set();
  for (const m of text.matchAll(/export\s+(?:async\s+)?function\s+([$\w]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s+(?:const|let|var|class)\s+([$\w]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const t = part.trim();
      if (!t) continue;
      const as = t.split(/\s+as\s+/);
      names.add((as[1] || as[0]).trim());
    }
  }
  return names;
}

const srcRoot = path.join(root, "src");
const srcJs = allJs.filter((file) => file.startsWith(srcRoot + path.sep));
const exportMap = new Map(srcJs.map((file) => [file, exportedNames(readFileSync(file, "utf8"))]));
const brokenImports = [];
for (const file of srcJs) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/import\s+([\s\S]*?)\s+from\s+['"](\.\.?\/[^'"]+)['"]/g)) {
    const spec = m[1];
    const target = path.resolve(path.dirname(file), m[2]);
    const names = exportMap.get(target);
    if (!names) {
      brokenImports.push(`${path.relative(root, file)} -> missing file ${m[2]}`);
      continue;
    }
    const brace = spec.match(/\{([^}]+)\}/);
    if (!brace) continue;
    for (const part of brace[1].split(",")) {
      const t = part.trim();
      if (!t || t.startsWith("type ")) continue;
      const imported = t.split(/\s+as\s+/)[0].trim();
      if (!names.has(imported)) {
        brokenImports.push(`${path.relative(root, file)} imports ${imported} from ${m[2]}`);
      }
    }
  }
}
assert.deepEqual(brokenImports, [], `Service worker cannot start:\n${brokenImports.join("\n")}`);

console.log(`UI & repo integrity passed: manifest v${manifest.version}, ${htmlIds.size} HTML IDs, 0 missing IDs, ${allJs.length} JS/MJS syntax-checked.`);
