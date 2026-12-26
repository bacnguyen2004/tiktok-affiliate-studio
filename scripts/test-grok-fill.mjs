import assert from "node:assert/strict";
import { fillGrokComposer } from "../src/content/grok-fill.js";

class Textarea {
  value = "";
  getBoundingClientRect() { return { width: 300, height: 80, bottom: 600 }; }
  focus() {}
  click() {}
  dispatchEvent() { return true; }
}

class Transfer {
  files = [];
  items = { add: (file) => this.files.push(file) };
  setData(_type, value) { this.text = value; }
}

globalThis.HTMLTextAreaElement = Textarea;
globalThis.HTMLInputElement = class {};
globalThis.DataTransfer = Transfer;
globalThis.File = class {
  constructor(parts, name, options) { Object.assign(this, { parts, name, type: options.type }); }
};
globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });

async function run(failedUrl, imageUrls = ["image-1", "image-2"]) {
  const composer = new Textarea();
  const fileInput = { accept: "image/*", files: [], dispatchEvent() {} };
  composer.parentElement = {
    querySelectorAll(selector) {
      if (selector === "img") return fileInput.files.map(() => ({
        src: "blob:image", getBoundingClientRect: () => ({ width: 48, height: 48, bottom: 600 }),
      }));
      return [];
    },
  };
  globalThis.location = { origin: "https://grok.com", pathname: "/", href: "https://grok.com/" };
  let sends = 0;
  const sendButton = {
    disabled: false,
    title: "Send",
    getAttribute: () => "",
    getBoundingClientRect: () => ({ width: 30, height: 30, bottom: 600 }),
    click: () => { sends += 1; },
  };
  globalThis.document = {
    querySelectorAll(selector) {
      if (selector === "*") return [];
      if (selector.includes("button")) return [sendButton];
      if (selector.includes("input[type='file']")) return [fileInput];
      return [composer];
    },
  };
  globalThis.ClipboardEvent = class {
    constructor(type, init = {}) { Object.assign(this, init, { type }); }
  };
  globalThis.DragEvent = class {
    constructor(type, init = {}) { Object.assign(this, init, { type }); }
  };
  globalThis.fetch = async (url) => {
    if (url === failedUrl) throw new Error("image unavailable");
    return { ok: true, blob: async () => new Blob([new Uint8Array(100)], { type: "image/jpeg" }) };
  };
  const result = await fillGrokComposer({ text: "Render the YUN mouse", imageUrls });
  return { result, sends };
}

const partial = await run("image-2");
assert.equal(partial.result.productFiles, 1);
assert.equal(partial.result.allFilesReady, false);
assert.equal(partial.result.sent, false);
assert.equal(partial.sends, 0);

const complete = await run(null);
assert.equal(complete.result.productFiles, 2);
assert.equal(complete.result.allFilesReady, true);
assert.equal(complete.result.sent, true);
assert.equal(complete.sends, 1);
const sharedImage = `data:image/jpeg;base64,${Buffer.alloc(100, 7).toString("base64")}`;
const fromChatGpt = await run(null, [sharedImage]);
assert.equal(fromChatGpt.result.productFiles, 1);
assert.equal(fromChatGpt.result.sent, true);

// Grok uses a rich-text editor that can change when images attach. A visible
// prompt in the DOM is not proof that the editor sends that prompt.
async function runAutomaticEditor(attachmentReplacesText, keepStaleEditorState = false, postWrongText = false, staleAttachments = false, attachMentions = false, leftoverMention = false, bodyIncludesComposer = false) {
  const prompt = "Create one complete 30-second product video using the attached product photos. "
    + "Then show natural cooking movements and describe the product accurately. ".repeat(8);
  let previews = staleAttachments ? Array.from({ length: 3 }, () => ({
    src: "blob:old-product", getBoundingClientRect: () => ({ width: 48, height: 48, bottom: 700 }),
  })) : [];
  const overflow = {
    textContent: "+12", parentElement: { querySelector: () => previews[0] },
    getBoundingClientRect: () => ({ width: 24, height: 24, bottom: 700 }),
  };
  let posted = "";
  let sends = 0;
  let editorValue = prompt;
  const composer = {
    textContent: "", isContentEditable: true,
    get innerText() { return this.textContent; },
    getBoundingClientRect() { return { width: 360, height: 80, bottom: 700 }; },
    focus() {}, click() {},
    closest(selector) { return selector === "form" ? form : null; },
    dispatchEvent(event) {
      if (event.type === "paste" && event.clipboardData?.text) {
        this.textContent = event.clipboardData.text;
        if (!keepStaleEditorState) editorValue = event.clipboardData.text;
      }
      return true;
    },
  };
  const fileInput = {
    accept: "image/*", files: [],
    dispatchEvent(event) {
      if (event.type === "change") {
        previews = this.files.map(() => ({
          src: "blob:image", getBoundingClientRect: () => ({ width: 48, height: 48, bottom: 700 }),
        }));
        editorValue = keepStaleEditorState ? "@image.jpg Hi" : attachMentions ? "@image.jpg" : "";
        if (attachmentReplacesText || attachMentions) composer.textContent = editorValue;
      }
      return true;
    },
  };
  let stopping = false;
  const sendButton = {
    disabled: false, title: "Send", textContent: "",
    getAttribute(name) { return name === "data-testid" ? (stopping ? "stop-button" : "send-button") : ""; },
    getBoundingClientRect: () => ({ width: 32, height: 32, bottom: 700 }),
    click() {
      sends += 1;
      posted = postWrongText ? "@image.jpg Hi" : editorValue;
      composer.textContent = leftoverMention ? "@image.jpg" : "";
      stopping = true;
    },
  };
  const form = {
    querySelectorAll(selector) {
      if (selector === "*") return [];
      if (selector === "img") return previews;
      if (selector === "span, div, button" && staleAttachments) return [overflow];
      if (selector.includes("button")) return [sendButton];
      if (selector.includes("input[type='file']")) return [fileInput];
      return [];
    },
    contains(el) { return el === sendButton; },
  };
  globalThis.document = {
    body: { get innerText() { return bodyIncludesComposer ? `${composer.textContent || ""}${posted}` : posted; } },
    execCommand(command) {
      if (command === "delete") { composer.textContent = ""; editorValue = ""; return true; }
      if (command === "insertText") {
        if (keepStaleEditorState) return false;
        composer.textContent = prompt;
        editorValue = prompt;
        return true;
      }
      return false;
    },
    querySelectorAll(selector) {
      if (selector === "*") return [];
      if (selector === "span, div, button" && staleAttachments) return [overflow];
      if (selector.includes("[contenteditable]")) return [composer];
      if (selector.includes("input[type='file']")) return [fileInput];
      if (selector.includes("button")) return [sendButton];
      return [];
    },
    createRange: attachMentions ? () => ({ selectNodeContents() {}, removeAllRanges() {}, addRange() {}, collapse() {} }) : undefined,
  };
  globalThis.getSelection = attachMentions ? () => ({ removeAllRanges() {}, addRange() {} }) : undefined;
  globalThis.location = { origin: "https://grok.com" };
  globalThis.InputEvent = class { constructor(type) { this.type = type; } };
  globalThis.Event = class { constructor(type) { this.type = type; } };
  globalThis.ClipboardEvent = class {
    constructor(type, init = {}) { Object.assign(this, init, { type }); }
  };
  globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob([new Uint8Array(100)], { type: "image/jpeg" }) });
  const originalTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback) => originalTimeout(callback, 0);
  let result;
  try {
    result = await fillGrokComposer({ text: prompt, imageUrls: ["image-1"], automatic: true, manual: true, freshChat: false });
  } finally {
    globalThis.setTimeout = originalTimeout;
  }
  return { result, sends, posted, prompt };
}

const replaced = await runAutomaticEditor(true);
assert.equal(replaced.result.sent, true);
assert.equal(replaced.posted, replaced.prompt);
assert.equal(replaced.sends, 1);

// Paste can fill the visible composer while the editor's internal send buffer stays stale.
// We click Send when the visible prompt matches; confirmation loop still rejects a wrong post.
const staleEditor = await runAutomaticEditor(false, true);
assert.equal(staleEditor.result.sent, false, "wrong posted message must not count as success");

const wrongPost = await runAutomaticEditor(true, false, true);
assert.equal(wrongPost.posted, "@image.jpg Hi");
assert.equal(wrongPost.sends, 1);
assert.equal(wrongPost.result.sent, false, "a wrong posted message must not count as success");

const mentions = await runAutomaticEditor(false, false, false, false, true);
assert.equal(mentions.posted, mentions.prompt);
assert.equal(mentions.result.sent, true);

const leftover = await runAutomaticEditor(true, false, false, false, false, true);
assert.equal(leftover.posted, leftover.prompt);
assert.equal(leftover.result.sent, true, "chip @image.jpg leftover must not block send confirm");
assert.equal(leftover.sends, 1);

const composerOnPage = await runAutomaticEditor(true, false, false, false, false, false, true);
assert.equal(composerOnPage.result.sent, true, "composer text in page body must not count as a prior post");
assert.equal(composerOnPage.sends, 1);

// Classic soft leftover: leftover chips no longer hard-fail the whole fill.
const oldPhotos = await runAutomaticEditor(false, false, false, true);
assert.equal(oldPhotos.result.error.includes("ảnh đính kèm cũ"), false);

console.log("Grok image attachment checks passed");
