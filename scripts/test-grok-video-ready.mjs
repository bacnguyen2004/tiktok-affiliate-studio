import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { inspectGrokVideoStatus } from "../src/content/grok-video-ready.js";

function el(tag, props = {}) {
  return {
    tagName: tag.toUpperCase(),
    disabled: !!props.disabled,
    className: props.className || "",
    textContent: props.textContent || "",
    title: props.title || "",
    value: props.value,
    getAttribute: (name) => props.attrs?.[name] ?? (name === "aria-label" ? props.ariaLabel : null) ?? null,
    getBoundingClientRect: () => props.rect || { width: 40, height: 40 },
    querySelector: () => null,
    ...props.extra,
  };
}

function withDom({ text = "", buttons = [], videos = [], extras = [], users = [] }) {
  const all = [...buttons, ...videos, ...extras, ...users];
  const body = {
    innerText: text,
    querySelectorAll(sel) {
      if (sel === "button, [role='button'], a") return buttons;
      if (sel === "video") return videos;
      if (sel === '[data-message-author-role="user"]') return users;
      if (sel === "[role='progressbar'], progress") {
        return extras.filter((node) => node.getAttribute?.("role") === "progressbar" || node.tagName === "PROGRESS");
      }
      if (sel === "span, div, p, label") return extras.filter((node) => /SPAN|DIV|P|LABEL/.test(node.tagName || ""));
      if (sel === "*") return all;
      return [];
    },
  };
  globalThis.document = {
    body,
    querySelectorAll: (sel) => body.querySelectorAll(sel),
  };
  globalThis.location = { pathname: "/imagine/post/x" };
}

// Still generating at 10% with preview <video> must stay BUSY (the user bug).
withDom({
  text: "Edit video\nGenerating video...\nPost",
  buttons: [
    el("button", { ariaLabel: "Make video", textContent: "Make video" }),
    el("button", { ariaLabel: "Download", textContent: "Download" }),
  ],
  videos: [{
    currentSrc: "blob:https://grok.com/preview",
    src: "blob:https://grok.com/preview",
    duration: 12,
    readyState: 4,
    querySelector: () => null,
  }],
  extras: [el("span", { textContent: "10%" })],
});
{
  const s = inspectGrokVideoStatus();
  assert.equal(s.state, "busy", "preview video during Generating must not be ready");
  assert.equal(s.progress, 10);
}

withDom({
  text: "Generating video...",
  buttons: [el("button", { ariaLabel: "Make video", textContent: "Make video", disabled: true })],
  videos: [],
});
assert.equal(inspectGrokVideoStatus().state, "busy");

withDom({
  text: "Something went wrong",
  buttons: [],
});
assert.equal(inspectGrokVideoStatus().state, "error");

withDom({
  text: "Your video\nPost",
  buttons: [
    el("button", { ariaLabel: "Download", textContent: "Download" }),
    el("button", { ariaLabel: "Make video", textContent: "Make video" }),
  ],
  videos: [{
    currentSrc: "https://assets.grok.com/users/x/generated/y/generated_video.mp4",
    src: "",
    duration: 30,
    readyState: 4,
    querySelector: () => null,
  }],
});
assert.equal(inspectGrokVideoStatus().state, "ready");

// Finished UI: Generating gone, Make video enabled, no labeled Download → idle + postGenerateIdle.
withDom({
  text: "Edit video\nPost\nRemix",
  buttons: [el("button", { ariaLabel: "Make video", textContent: "Make video" })],
  videos: [],
});
{
  const s = inspectGrokVideoStatus();
  assert.equal(s.state, "idle");
  assert.equal(s.postGenerateIdle, true);
  assert.equal(s.makeVideoEnabled, true);
}

// Reproduce the timeout with a full submitted prompt still visible beside a playable video.
const prompt = readFileSync(new URL("../docs/samples/alltou-shaver-v7.txt", import.meta.url), "utf8");
assert.match(prompt, /70–90%/);
const finished = { currentSrc: "https://assets.grok.com/users/x/generated/y/generated_video.mp4", duration: 15, readyState: 4 };
const download = el("button", { ariaLabel: "Download" });
withDom({ text: "Caption", buttons: [el("button", { ariaLabel: "Download image" })] });
assert.equal(inspectGrokVideoStatus().state, "idle");
const slider = el("div", { attrs: { role: "slider", "aria-valuenow": "0" } });
const inline = el("span", {textContent: "90%"});
withDom({ text: prompt + "\nDiscount 25%\nYour video", buttons: [download], videos: [finished], extras: [slider, inline] });
const ready = runInNewContext(`(${inspectGrokVideoStatus.toString()})()`, { document });
assert.equal(ready.state, "ready");
assert.equal(ready.progress, 100);
withDom({ text: prompt, extras: [slider, inline] });
assert.equal(inspectGrokVideoStatus().state, "idle");
for (const [status, extra, expected] of [
  ["Generating video... 31%", [], 31],
  ["Đang tạo video…\n47%", [], 47],
  ["", [el("div", {attrs: {role:"progressbar", "aria-valuenow":"32", "aria-valuemax":"80"}})], 40],
  ["", [el("progress", {value: 0.5, extra: {max:1}})], 50],
  ["63%", [el("span", {textContent: "63%"})], 63],
]) {
  withDom({ text: prompt + "\n" + status, buttons: [download], videos: [finished], extras: extra });
  const result = inspectGrokVideoStatus();
  assert.equal(result.state, "busy");
  assert.equal(result.progress, expected);
}
withDom({text: prompt + "\nYour video", videos: [finished], extras: [
  el("progress", {value: 1, extra: {max:1}}),
  el("div", {attrs:{role:"progressbar", "aria-valuenow":"5"}, extra:{getClientRects:()=>[]}}),
]});
assert.equal(inspectGrokVideoStatus().state, "ready");

// A lost watch after Grok opens the new chat must keep polling. A different watch or a different conversation still stops.
function memoryStore() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}
const busyDom = () => withDom({
  text: "hello prompt\nGenerating video...",
  buttons: [el("button", { ariaLabel: "Make video", textContent: "Make video", disabled: true })],
});
delete globalThis.__studioGrokWatch;
globalThis.sessionStorage = memoryStore();
busyDom();
globalThis.location = { origin: "https://grok.com", href: "https://grok.com/chat/new", pathname: "/chat/new", search: "" };
assert.equal(inspectGrokVideoStatus({ watchId: "run-1" }).state, "busy");
globalThis.__studioGrokWatch = { id: "other", prefix: "x", previousVideos: new Set(), previousButtons: new WeakSet() };
assert.equal(inspectGrokVideoStatus({ watchId: "run-1" }).state, "changed");
delete globalThis.__studioGrokWatch;
const storage = memoryStore();
globalThis.sessionStorage = storage;
storage.setItem("__studioGrokWatch", JSON.stringify({ id: "run-2", prefix: "helloprompt", lockedConversationId: "", observed: false, fileRetries: 0 }));
busyDom();
globalThis.location = { origin: "https://grok.com", href: "https://grok.com/", pathname: "/", search: "" };
assert.equal(inspectGrokVideoStatus({ watchId: "run-2" }).state, "busy");
assert.equal(globalThis.__studioGrokWatch.lockedConversationId, "");
withDom({
  text: "hello prompt\nGenerating video...",
  buttons: [el("button", { ariaLabel: "Make video", textContent: "Make video", disabled: true })],
  users: [{ innerText: "hello prompt" }],
});
globalThis.location = { origin: "https://grok.com", href: "https://grok.com/chat/abc", pathname: "/chat/abc", search: "" };
assert.notEqual(inspectGrokVideoStatus({ watchId: "run-2" }).state, "changed");
assert.equal(globalThis.__studioGrokWatch.lockedConversationId, "abc");
globalThis.location = { origin: "https://grok.com", href: "https://grok.com/chat/zzz", pathname: "/chat/zzz", search: "" };
assert.equal(inspectGrokVideoStatus({ watchId: "run-2" }).state, "changed");
globalThis.location = { origin: "https://muse.ai", href: "https://muse.ai/", pathname: "/", search: "" };
assert.equal(inspectGrokVideoStatus({ watchId: "run-2" }).state, "changed");
assert.match(readFileSync(new URL("../src/content/grok-fill.js", import.meta.url), "utf8"), /sessionStorage\.setItem\("__studioGrokWatch"/);
assert.match(readFileSync(new URL("../src/panel/video.js", import.meta.url), "utf8"), /GROK_VIDEO_READY/);
console.log("Grok progress and completion checks passed, including prompt percentages and live previews");
