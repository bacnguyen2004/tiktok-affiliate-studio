import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_GROK_URL,
  normalizeGrokUrl,
  isValidGrokUrl,
  validateGrokUrlInput,
  getGrokTargetUrl,
  readStoredGrokTarget,
  isCustomGrokTarget,
  isDefaultGrokTarget,
  grokTargetLabel,
  doesTabMatchGrokTarget,
  pickGrokTabForTarget,
  grokFreshChatUrl,
  videoChatMatchPatterns,
} from "../src/core/grok-chat.js";
import { openCleanGrokTab } from "../src/background/tabs.js";

let passed = 0;
function check(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

// --- validation & normalization ---
check("empty falls back to default", normalizeGrokUrl("") === DEFAULT_GROK_URL && normalizeGrokUrl("   ") === DEFAULT_GROK_URL);
check("project URL kept", normalizeGrokUrl("https://grok.com/project/abc123") === "https://grok.com/project/abc123");
check("project URL without scheme", normalizeGrokUrl("grok.com/project/abc123") === "https://grok.com/project/abc123");
check("www + hash normalized", normalizeGrokUrl("https://www.grok.com/project/abc123#top") === "https://grok.com/project/abc123");
check("imagine accepted", normalizeGrokUrl("https://grok.com/imagine") === "https://grok.com/imagine");
check("chat URL accepted", normalizeGrokUrl("https://grok.com/c/xyz") === "https://grok.com/c/xyz");
check("root accepted", normalizeGrokUrl("https://grok.com/") === "https://grok.com/");
check("x.com grok accepted", normalizeGrokUrl("https://x.com/i/grok") === "https://x.com/i/grok");
check("muse accepted", normalizeGrokUrl("https://muse.ai/thread/new") === "https://muse.ai/thread/new");
check("non-grok host rejected", normalizeGrokUrl("https://example.com/project/abc") === "");
check("x.com non-grok path rejected", normalizeGrokUrl("https://x.com/home") === "");
check("garbage rejected", normalizeGrokUrl("not a url ::") === "");
check("javascript URL rejected", normalizeGrokUrl("javascript:alert(1)") === "");
check("isValidGrokUrl mirrors normalize", isValidGrokUrl("https://grok.com/project/a") && !isValidGrokUrl("https://google.com"));
const bad = validateGrokUrlInput("https://example.com");
check("invalid input gives Vietnamese error", !bad.ok && /Link Grok không hợp lệ/.test(bad.error));
check("saving default stores empty", validateGrokUrlInput("https://grok.com/imagine").url === "" && validateGrokUrlInput("").ok);
check("saving project stores normalized URL", validateGrokUrlInput("grok.com/project/p1").url === "https://grok.com/project/p1");

// --- storage keys / legacy ---
check("reads grokTargetUrl first", readStoredGrokTarget({ grokTargetUrl: "https://grok.com/project/a", grokProjectUrl: "https://grok.com/project/b" }) === "https://grok.com/project/a");
check("reads legacy grokProjectUrl", readStoredGrokTarget({ grokProjectUrl: "https://grok.com/project/b" }) === "https://grok.com/project/b");
check("reads legacy grokUrl", getGrokTargetUrl({ grokUrl: "grok.com/project/c" }) === "https://grok.com/project/c");
check("no setting → default", getGrokTargetUrl({}) === DEFAULT_GROK_URL);
check("invalid stored → default", getGrokTargetUrl({ grokTargetUrl: "https://example.com" }) === DEFAULT_GROK_URL);

// --- custom vs default ---
check("project is custom", isCustomGrokTarget("https://grok.com/project/abc"));
check("bot is custom", isCustomGrokTarget("https://grok.com/bot/abc"));
check("empty is not custom", !isCustomGrokTarget("") && !isCustomGrokTarget(undefined));
check("imagine is default", isDefaultGrokTarget("https://grok.com/imagine") && !isCustomGrokTarget("https://grok.com/imagine"));
check("home is default", isDefaultGrokTarget("https://grok.com/"));
check("labels", grokTargetLabel("https://grok.com/project/abc") === "Project Grok" && grokTargetLabel("") === "Mặc định: grok.com");

// --- tab matching ---
const project = "https://grok.com/project/abc123";
check("same project tab matches", doesTabMatchGrokTarget("https://grok.com/project/abc123", project));
check("same project with old chat matches", doesTabMatchGrokTarget("https://grok.com/project/abc123?chat=old", project));
check("www project tab matches", doesTabMatchGrokTarget("https://www.grok.com/project/abc123", project));
check("imagine tab does not match project", !doesTabMatchGrokTarget("https://grok.com/imagine", project));
check("home tab does not match project", !doesTabMatchGrokTarget("https://grok.com/", project));
check("other project does not match", !doesTabMatchGrokTarget("https://grok.com/project/zzz", project));
check("project id prefix does not match", !doesTabMatchGrokTarget("https://grok.com/project/abc1234", project));
check("default target matches any grok tab", doesTabMatchGrokTarget("https://grok.com/imagine", "") && doesTabMatchGrokTarget("https://grok.com/project/x", ""));
check("non-grok tab never matches", !doesTabMatchGrokTarget("https://chatgpt.com/", ""));

const tabs = [
  { id: 1, url: "https://grok.com/imagine", active: false },
  { id: 2, url: "https://grok.com/project/other", active: true },
  { id: 3, url: "https://grok.com/project/abc123?chat=prev", active: true },
];
check("custom project picks the project tab", pickGrokTabForTarget(tabs, project)?.id === 3);
check("custom project with no matching tab → null (open new)", pickGrokTabForTarget(tabs.slice(0, 2), project) === null);
check("default picks non-active grok tab", pickGrokTabForTarget(tabs, "")?.id === 1);

// --- fresh URL keeps project ---
check("fresh project URL drops old chat", grokFreshChatUrl(project + "?chat=old") === project);
check("fresh default stays grok.com", grokFreshChatUrl("") === "https://grok.com/");
check("x grok match patterns", videoChatMatchPatterns("https://x.com/i/grok").includes("https://x.com/i/grok*"));

// --- openCleanGrokTab integration with mocked chrome.tabs ---
function mockTabs(initial) {
  const store = initial.map((t) => ({ ...t }));
  const log = { created: [], updated: [] };
  let nextId = 100;
  globalThis.chrome = {
    tabs: {
      query: async () => store.map((t) => ({ ...t })),
      get: async (id) => ({ ...store.find((t) => t.id === id), status: "complete" }),
      update: async (id, props) => {
        log.updated.push({ id, ...props });
        const t = store.find((x) => x.id === id);
        if (props.url) t.url = props.url;
        return { ...t };
      },
      create: async (props) => {
        const t = { id: nextId++, status: "complete", active: props.active, url: props.url };
        store.push(t);
        log.created.push(props.url);
        return { ...t };
      },
    },
  };
  return { store, log };
}

{
  const m = mockTabs([{ id: 1, url: "https://grok.com/imagine", active: false }]);
  const id = await openCleanGrokTab(project, await chrome.tabs.query());
  check("project target does not hijack an /imagine tab", m.store.find((t) => t.id === 1).url === "https://grok.com/imagine");
  check("project target opens a new tab at the project URL", m.log.created.length === 1 && m.log.created[0] === project && id !== 1);
}
{
  const m = mockTabs([
    { id: 1, url: "https://grok.com/imagine", active: false },
    { id: 5, url: "https://grok.com/project/abc123?chat=old", active: false },
  ]);
  const id = await openCleanGrokTab(project, await chrome.tabs.query());
  check("project target reuses the matching project tab", id === 5 && m.log.created.length === 0);
  check("matching project tab with old chat is reset to clean project", m.store.find((t) => t.id === 5).url === project);
  check("imagine tab untouched", m.store.find((t) => t.id === 1).url === "https://grok.com/imagine");
}
{
  const m = mockTabs([{ id: 1, url: "https://grok.com/project/other", active: false }]);
  await openCleanGrokTab(project, await chrome.tabs.query());
  check("different project tab is not reused", m.store.find((t) => t.id === 1).url === "https://grok.com/project/other" && m.log.created[0] === project);
}
{
  const m = mockTabs([{ id: 1, url: "https://grok.com/imagine", active: false }]);
  const id = await openCleanGrokTab("", await chrome.tabs.query());
  check("default target keeps reusing existing grok tab", id === 1 && m.log.created.length === 0);
}

// --- content script: project pages ---
const fillSrc = readFileSync(new URL("../src/content/grok-fill.js", import.meta.url), "utf8");
check("grok-fill has no /imagine-only guard", !/includes\(["']\/imagine/.test(fillSrc) && !/pathname\s*[!=]==?\s*["']\/imagine/.test(fillSrc));
const freshFn = fillSrc.slice(fillSrc.indexOf("async function startFreshChat()"), fillSrc.indexOf("function composerRoot()"));
check("startFreshChat stays inside /project/ pages", /\/project\\\/\/i\.test\(location\.pathname[^)]*\)\)\s*return true;/.test(freshFn));
check("startFreshChat stays inside /bot/ pages", /\/bot\\\/\/i\.test\(location\.pathname[^)]*\)\)\s*return true;/.test(freshFn));

// --- UI wiring ---
const html = readFileSync(new URL("../src/sidepanel.html", import.meta.url), "utf8");
for (const id of ["input-grok-url", "input-video-grok-url", "btn-video-grok-save", "btn-video-grok-reset", "video-grok-target-badge", "video-grok-target-hint"]) {
  check("HTML has #" + id, html.includes('id="' + id + '"'));
}
const videoPanel = html.slice(html.indexOf('id="panel-video"'), html.indexOf('id="panel-telegram"'));
check("Video tab contains the Grok link field", videoPanel.includes('id="input-video-grok-url"'));

// --- service worker module graph must load (catches broken named imports) ---
{
  const { spawnSync } = await import("node:child_process");
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", "await import(process.argv[1])", new URL("../src/background.js", import.meta.url).href], { encoding: "utf8" });
  const err = String(res.stderr || "");
  check("background.js module graph resolves (no missing export)", !/does not provide an export named|Cannot find module/.test(err));
  const ui = spawnSync(process.execPath, ["--input-type=module", "-e", "await import(process.argv[1])", new URL("../src/sidepanel.js", import.meta.url).href], { encoding: "utf8" });
  check("sidepanel.js module graph resolves (no missing export)", !/does not provide an export named|Cannot find module/.test(String(ui.stderr || "")));
}
check("saved project link drops old ?chat=", normalizeGrokUrl("https://grok.com/project/abc123?chat=zzz") === "https://grok.com/project/abc123");

console.log("Grok URL / Project routing checks passed: " + passed);
