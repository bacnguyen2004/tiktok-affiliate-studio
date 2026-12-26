import assert from "node:assert/strict";
import vm from "node:vm";
import { readChatGptReply } from "../src/content/chatgpt-reply.js";
import { validateWebReply, waitForWebReply } from "../src/core/web-flow.js";

const marker = "Studio-1234567890123-abc12345";
const prompt = [
  "Create one complete 30-second vertical 9:16 TikTok Shop affiliate video for the Vietnamese market.",
  "1. PRODUCT IDENTITY LOCK", "Keep the photographed pan's exact shape and finish.",
  "2. CHARACTER LOCK", "Only show hands using the pan.",
  "3. ENVIRONMENT", "Use a real Vietnamese kitchen.",
  "4. VIDEO TIMELINE", "Show the pan in use throughout thirty seconds.",
  "5. PHYSICAL REALISM LOCK", "Food and cooking motion obey real physics.",
  "6. CAMERA AND EDITING", "Use natural close shots and clear cuts.",
  "7. AUDIO", "Use a natural Southern Vietnamese voice.",
  "8. CONTENT COMPLIANCE", "Keep all product claims grounded in the photos.",
  "9. TIKTOK CAPTION", "Describe the pan and its uses without invented claims.",
  "10. FINAL QUALITY CONTROL", "Verify the pan is consistent and the video lasts exactly 30 seconds.",
  "Final checks: ".repeat(35),
].join("\n");

function turn(role, text) {
  return {
    dataset: {}, textContent: text, innerText: text,
    getAttribute(name) { return name === "data-message-author-role" ? role : null; },
    querySelectorAll() { return []; }, querySelector() { return null; },
    closest() { return this; },
    cloneNode() { return { textContent: text, querySelectorAll() { return []; } }; },
  };
}

function isolatedReader(turns) {
  const document = {
    body: { innerText: turns.map((item) => item.innerText).join("\n") },
    querySelectorAll(selector) {
      if (selector === '*') return [];
      if (selector.includes('data-message-author-role="user"')) return turns;
      return [];
    },
  };
  return vm.runInNewContext(`(${readChatGptReply.toString()})`, {
    document, location: { origin: "https://chatgpt.com", pathname: "/c/test" },
    navigator: {}, setTimeout,
  });
}

assert.equal(validateWebReply(prompt, 30), prompt.trim());
const projectPrompt = prompt.replace(/^Create one complete[^\n]+\n/, "").trim();
assert.equal(validateWebReply(projectPrompt, 30), projectPrompt);
const thirteenSections = prompt
  .replace("9. TIKTOK CAPTION", "9. NEGATIVE PROMPT\nNo invented claims.\n10. FINAL VOICE SCRIPT\nRead natural Vietnamese dialogue.\n11. COVER IMAGE\nShow the pan clearly.\n12. TIKTOK CAPTION & HASHTAGS")
  .replace("10. FINAL QUALITY CONTROL", "13. FINAL QUALITY CONTROL");
assert.equal(validateWebReply(`${marker}\n${thirteenSections}`, 30), thirteenSections.trim());
const alternateProject = projectPrompt.replace("1. PRODUCT IDENTITY LOCK", "1. VIDEO GOAL")
  .replace("Keep the photographed pan's exact shape", "PRODUCT IDENTITY: Keep the photographed pan's exact shape")
  + "\n" + "Verify every visible detail against the product photos. ".repeat(45);
assert.equal(validateWebReply(alternateProject, 30), alternateProject.trim());
assert.throws(() => validateWebReply(projectPrompt.replace(/30 seconds/g, "15 seconds"), 30));
assert.throws(() => validateWebReply(projectPrompt.split("10. FINAL QUALITY CONTROL")[0], 30));
assert.throws(() => validateWebReply(prompt.split("10. FINAL QUALITY CONTROL")[0], 30));
const reader = isolatedReader([turn("user", marker), turn("assistant", prompt)]);
assert.equal((await reader(marker)).text, prompt.trim());
assert.equal((await isolatedReader([turn("user", marker)])(marker)).waiting, "answer");
const v7 = ["VIDEO OBJECTIVE", "Create a complete 30-second vertical 9:16 video.", "PRODUCT REFERENCE",
  "Original pan", "CREATIVE DIRECTION", "Cooking with friends", "CHARACTER", "Hands only", "ENVIRONMENT", "Home",
  "VIDEO STORY", "0–30 seconds", "Voiceover:", '"Xem chảo trong giỏ nha."', "CAMERA AND VISUAL STYLE",
  "Find the useful details.", "AUDIO AND VOICE PERFORMANCE", "Warm voice and room tone.", "ESSENTIAL REQUIREMENTS",
  "Use only the original product as photographed and avoid promotional overlays or music."].join("\n");
const partial = v7.split("ESSENTIAL REQUIREMENTS")[0];
const states = [
  { waiting: "stream", length: partial.length },
  { text: partial, done: true },
  { text: partial, done: true },
  ...Array.from({ length: 9 }, () => ({ text: v7, done: true })),
];
let tick = 0;
let reads = 0;
const oldChrome = globalThis.chrome;
globalThis.chrome = {
  tabs: { get: async () => ({ status: "complete", url: "https://chatgpt.com/c/test" }) },
  scripting: { executeScript: async () => [{ result: states[Math.min(reads++, states.length - 1)] }] },
};
try {
  assert.equal(await waitForWebReply({
    tabId: 1, marker, duration: 30,
    sleep: async (ms) => { tick += ms; }, now: () => tick,
    checkEnabled: async () => {},
  }), validateWebReply(v7, 30));
  assert.ok(reads >= 8, "reader must wait for a stable completed reply");
  const freeform = "Use the attached product photos to make one coherent video. ".repeat(12);
  assert.equal((await isolatedReader([turn("user", marker), turn("assistant", freeform)])(marker)).text, freeform.trim());
  tick = 0;
  globalThis.chrome.scripting.executeScript = async () => [{ result: { text: freeform, done: true } }];
  await assert.rejects(waitForWebReply({
    tabId: 1, marker, duration: 30,
    sleep: async (ms) => { tick += ms; }, now: () => tick,
    checkEnabled: async () => {},
  }), /V7/);
} finally {
  globalThis.chrome = oldChrome;
}
console.log("ChatGPT reply reader works after Chrome-style function serialization");
