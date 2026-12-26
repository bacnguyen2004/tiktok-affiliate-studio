import assert from "node:assert/strict";
import { buildGptWebPrompt, buildGptProjectPayload, buildProductAnalysis, uniqueImageUrls, tuneSystemPrompt } from "../src/core/gpt-web.js";
import { fillChatGptComposer } from "../src/content/chatgpt-fill.js";

const prompt = buildGptWebPrompt({
  product: {
    productId: "1730110022202853864",
    title: "Nồi lẩu điện bí ngô",
    priceDisplay: "₫189.000",
    priceOriginal: "₫358.000",
    sold: "1.218 đã được bán",
    rating: "4.7",
    reviewCount: "86",
    galleryCount: 7,
    expectedCoverCount: 4,
    brand: "MISU",
    seller: "MISU",
    skus: [{ name: "Nồi Bí Ngô Tròn", price: "₫189.000" }],
    description: "Nồi lẩu điện 4L, kèm xửng hấp. #noilaudien",
  },
  imageCount: 4,
  priceMode: "auto",
  skuName: "Nồi Bí Ngô Tròn",
  skuPrice: "₫189.000",
});
assert.match(prompt, /Master Prompt/);
assert.match(prompt, /30-second/);
assert.match(prompt, /9:16/);
assert.match(prompt, /Only describe physical details actually confirmed/);
assert.match(prompt, /Nồi lẩu điện bí ngô/);
assert.match(prompt, /Ảnh đính kèm làm chuẩn/);
assert.match(prompt, /SKU khóa: Nồi Bí Ngô Tròn/);
assert.match(prompt, /Duration: 30 seconds|30-second/);
assert.match(prompt, /Giá trên trang: ₫189\.000 · gốc ₫358\.000/);
assert.deepEqual(uniqueImageUrls(["a", "b", "a", "c", "b"], 6), ["a", "b", "c"]);
const projectCopy = buildGptProjectPayload({
  product: {
    title: "Nồi lẩu điện bí ngô",
    priceDisplay: "₫189.000",
    sold: "1.218 đã được bán",
    rating: "4.7",
    description: "Nồi lẩu điện 4L kèm xửng hấp",
    skus: [{ name: "Nồi Bí Ngô Tròn", price: "₫189.000" }],
  },
  duration: 15,
  priceMode: "no_price",
  skuName: "Nồi Bí Ngô Tròn",
  skuPrice: "₫189.000",
  characterLabel: "Không lộ mặt. Không tạo mặt người. Voice-over only.",
  voiceStyle: "Nữ miền Nam",
  videoStyle: "hands",
  imageCount: 4,
});
assert.match(projectCopy, /Master Prompt V7/);
assert.match(projectCopy, /Sản phẩm: Nồi lẩu điện bí ngô/);
assert.match(projectCopy, /SKU: Nồi Bí Ngô Tròn\./);
assert.match(projectCopy, /Giá: ₫189\.000\./);
assert.match(projectCopy, /Thời lượng: 15 giây\./);
assert.match(projectCopy, /Phong cách: Hands-only UGC\./);
assert.match(projectCopy, /Giọng: Nữ miền Nam\./);
assert.match(projectCopy, /Giá trong thoại: Không nói giá\./);
assert.match(projectCopy, /Sử dụng ảnh đính kèm làm chuẩn sản phẩm\./);
assert.match(projectCopy, /VIDEO STORY\nCAMERA AND VISUAL STYLE\nAUDIO AND VOICE PERFORMANCE/);
assert.doesNotMatch(projectCopy, /Master Prompt V5|khuôn mặt Min/);
assert.match(buildGptProjectPayload({duration: 30}), /Master Prompt V7[\s\S]*30-second/);
assert.doesNotMatch(projectCopy, /### 1\.|scripts\.direct|alternateOpenings|JSON|Project Instructions|You are a talented Vietnamese|Nhiệm vụ:|### PRODUCT DATA|Deep Product Visual/);
const noSkuPrice = buildGptProjectPayload({
  product: { title: "Chảo Redchef", priceDisplay: "₫275.952", skus: [{ name: "Trắng 24 cm", price: "₫275.952" }] },
  duration: 15,
  priceMode: "exact_price",
  skuName: "Trắng 24 cm",
  skuPrice: "",
  videoStyle: "hands",
});
assert.match(noSkuPrice, /Giá trong thoại: Không nói giá\./);
assert.doesNotMatch(noSkuPrice, /Chỉ nói đúng/);
assert.match(buildProductAnalysis({ product: { title: "Bao lì xì" }, duration: 15 }), /chưa chọn phân loại cụ thể|đặc điểm chung/);
assert.match(prompt, /Đã bán: 1\.218 đã được bán/);
assert.match(prompt, /Đánh giá: 4\.7 \(86\)/);
assert.match(prompt, /Shop: MISU\n/);
assert.doesNotMatch(prompt, /MISU · MISU/);
assert.match(prompt, /#noilaudien/);
assert.match(prompt, /No on-camera presenter/);
assert.match(prompt, /₫189\.000/);
assert.doesNotMatch(prompt, /1730110022202853864/);

const custom = buildGptWebPrompt({
  systemPrompt: "Chỉ viết một câu mô tả nồi.",
  product: { title: "Nồi lẩu điện bí ngô" },
  imageCount: 1,
  priceMode: "no_price",
});
assert.match(custom, /^Chỉ viết một câu mô tả nồi\./);
assert.match(custom, /Nồi lẩu điện bí ngô/);
assert.doesNotMatch(custom, /8 mục/);

const card = buildProductAnalysis({
  product: {
    title: "Nồi lẩu điện đa năng COPCOP",
    priceDisplay: "₫419.999",
    priceOriginal: "₫600.000",
    sold: "78.4K đã được bán",
    rating: "4.8",
    reviewCount: "2.0K",
    galleryCount: 59,
    expectedCoverCount: 10,
    hashtags: ["#copcop"],
  },
  imageCount: 6,
  selectedCount: 8,
  priceMode: "auto",
});
assert.match(card, /₫419\.999 · gốc ₫600\.000/);
assert.match(card, /78\.4K đã được bán/);
assert.match(card, /4\.8 \(2\.0K\)/);
assert.match(card, /Ảnh đính kèm làm chuẩn/);
assert.doesNotMatch(card, /Ảnh: 59|Đã chọn: 8|bìa 10/);
assert.match(card, /#copcop/);
assert.match(tuneSystemPrompt("15 seconds: approximately 55–70 Vietnamese syllables."), /58–66/);

const replaced = buildGptWebPrompt({
  systemPrompt: "Luật riêng.",
  analysisText: "Phân tích tay.",
  product: { title: "Không được hiện", productId: "1730" },
  imageCount: 2,
});
assert.match(replaced, /^Luật riêng\.[\s\S]*Master Prompt V7[\s\S]*Phân tích tay\./);
assert.doesNotMatch(replaced, /Không được hiện/);

const bare = buildGptWebPrompt({
  systemPrompt: "  ",
  product: { title: "Nồi lẩu điện bí ngô" },
  imageCount: 1,
});
assert.match(bare, /Master Prompt V7/);
assert.match(bare, /Nồi lẩu điện bí ngô/);

const tuned = tuneSystemPrompt(`### CREATIVE DIRECTION

Create an original video.

### 7. AUDIO

Maintain natural speaking speed and complete every sentence within its assigned scene.
`);
assert.match(tuned, /strongest commercial selling points/);
assert.match(tuned, /rather than focusing excessively on a single minor feature/);
assert.match(tuned, /Let narration flow naturally across visual scenes/);
assert.doesNotMatch(tuned, /complete every sentence within its assigned scene/);
const twice = tuneSystemPrompt(tuned);
assert.equal(twice, tuned);
const sold = tuneSystemPrompt(`Naturally connect product features to everyday problems and buyer routines.
Focus primarily on storytelling progression from the first second.
Show the product in realistic everyday use before the call to action.
For multifunctional products, naturally showcase their versatility and everyday usefulness whenever relevant.`);
assert.match(sold, /Do not explain obvious product usage/);
assert.match(sold, /enthusiastic TikTok Shop affiliate creator/);
assert.doesNotMatch(sold, /everyday problems|storytelling progression|realistic everyday use|everyday usefulness/i);
assert.equal(tuneSystemPrompt(sold), sold);

const silent = buildGptWebPrompt({
  product: { title: "Bao lì xì" },
  imageCount: 2,
  priceMode: "no_price",
});
assert.match(silent, /Không nói giá/);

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
  setData() {}
}

globalThis.HTMLTextAreaElement = Textarea;
globalThis.HTMLInputElement = class {};
globalThis.DataTransfer = Transfer;
globalThis.File = class {
  constructor(parts, name, options) { Object.assign(this, { parts, name, type: options.type }); }
};
globalThis.ClipboardEvent = class {
  constructor(_type, init) { this.clipboardData = init?.clipboardData; }
};
globalThis.InputEvent = class {};
globalThis.KeyboardEvent = class {
  constructor(type, init = {}) { Object.assign(this, init, { type }); }
};
globalThis.PointerEvent = class {
  constructor(type, init = {}) { Object.assign(this, init, { type }); }
};
globalThis.MouseEvent = class {
  constructor(type, init = {}) { Object.assign(this, init, { type }); }
};
globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });

async function run(failedUrl) {
  const composer = new Textarea();
  const fileInput = {
    accept: "image/*",
    multiple: true,
    files: [],
    id: "upload-files",
    hasAttribute() { return false; },
    getAttribute() { return null; },
    dispatchEvent() {},
  };
  composer.parentElement = {
    querySelectorAll(selector) {
      if (selector === "img") return fileInput.files.map(() => composer);
      return document.querySelectorAll(selector);
    },
  };
  let sends = 0;
  const sendButton = {
    disabled: false,
    id: "",
    getAttribute(name) {
      if (name === "data-testid") return "send-button";
      if (name === "aria-label") return "Send prompt";
      return "";
    },
    hasAttribute() { return false; },
    getBoundingClientRect: () => ({ width: 30, height: 30, bottom: 600 }),
    click: () => { sends += 1; },
  };
  globalThis.document = {
    body: { innerText: "" },
    execCommand() { return true; },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      if (selector === "*") return [];
      if (selector.includes("data-message-author-role=\"user\"") || selector.includes("data-message-author-role='user'")) {
        return sends ? [{ textContent: composer.value, dataset: { messageAuthorRole: "user" } }] : [];
      }
      if (selector.includes("data-message-author-role=\"assistant\"") || selector.includes("data-message-author-role='assistant'")) {
        return [];
      }
      if (selector.includes("data-message-author-role")) return sends ? [{ textContent: composer.value }] : [];
      if (selector === "button, [role='button']" || selector === "button") return [sendButton];
      if (selector === "input[type='file']") return [fileInput];
      if (selector.includes("prompt-textarea")) return [composer];
      return [];
    },
  };
  globalThis.fetch = async (url) => {
    if (url === failedUrl) throw new Error("image unavailable");
    return { ok: true, blob: async () => new Blob([new Uint8Array(100)], { type: "image/jpeg" }) };
  };
  const result = await fillChatGptComposer({
    text: "Nhìn các ảnh sản phẩm đính kèm và viết một Master Prompt.",
    imageUrls: ["image-1", "image-2"],
  });
  return { result, sends, fileInput };
}

const partial = await run("image-2");
assert.equal(partial.result.productFiles, 1);
assert.equal(partial.result.allFilesReady, false);
assert.equal(partial.result.sent, false);
assert.equal(partial.sends, 0);

const complete = await run(null);
assert.equal(complete.result.productFiles, 2);
assert.equal(complete.result.filled, true);
assert.equal(complete.result.allFilesReady, true);
assert.equal(complete.result.sent, true);
assert.equal(complete.sends, 1);
assert.equal(complete.fileInput.files.length, 2);

console.log("GPT web prompt checks passed");
