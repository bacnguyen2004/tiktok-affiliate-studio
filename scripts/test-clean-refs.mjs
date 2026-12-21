// v3.6.0: clean studio product refs (cheapest OpenAI image model) + Grok ref priority.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHEAP_IMAGE_MODEL, CHEAP_IMAGE_MODEL_FALLBACKS, CHEAP_IMAGE_QUALITY, BEST_IMAGE_MODEL, IMAGE_MODEL_FALLBACKS,
  PRODUCT_ANGLE_VIEWS, selectAngleViews,
} from "../src/core/gpt-image.js";
import { selectProductImagesForGrok, grokRefSummary } from "../src/core/grok-refs.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (p) => readFileSync(path.join(root, p), "utf8");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Cheap model defaults, existing exports kept.
ok(CHEAP_IMAGE_MODEL === "gpt-image-1-mini", "CHEAP_IMAGE_MODEL is gpt-image-1-mini");
assert.deepEqual(CHEAP_IMAGE_MODEL_FALLBACKS, ["gpt-image-1-mini", "gpt-image-1.5", "gpt-image-1", "gpt-image-2.5-sunburst"]); checks += 1;
ok(CHEAP_IMAGE_QUALITY === "low", "cheap quality defaults to low");
ok(typeof BEST_IMAGE_MODEL === "string" && Array.isArray(IMAGE_MODEL_FALLBACKS), "existing image model exports kept");

// 2. PRODUCT_LOCK forbids boxes, cords, promo stickers.
const lock = PRODUCT_ANGLE_VIEWS[0].prompt.toLowerCase();
for (const needle of ["packaging boxes", "cardboard boxes", "coiled", "dangling power cords", "funnels", "promotional shop stickers", "banners"]) {
  ok(lock.includes(needle), "PRODUCT_LOCK mentions " + needle);
}
ok(lock.includes("exact product body, color, lid, handle"), "PRODUCT_LOCK keeps product identity");

// 3. Default 2 angles: front + three-quarter.
assert.deepEqual(selectAngleViews().map((v) => v.id), ["front", "three-quarter"]); checks += 1;
assert.deepEqual(selectAngleViews(2).map((v) => v.label), ["Chính diện", "Góc 3/4"]); checks += 1;

// 4. selectProductImagesForGrok.
const raw = ["https://l/1.jpg", "https://l/2.jpg", "https://l/3.jpg", "https://l/4.jpg", "https://l/5.jpg"];
const clean = [
  { id: "front", label: "Chính diện", dataUrl: "data:image/png;base64,AAA", model: "gpt-image-1-mini" },
  { id: "three-quarter", label: "Góc 3/4", dataUrl: "data:image/png;base64,BBB", model: "gpt-image-1-mini" },
  { id: "side", label: "Bên", dataUrl: "data:image/png;base64,CCC", model: "gpt-image-1-mini" },
];
let r = selectProductImagesForGrok({ selectedImages: raw, cleanProductImages: clean }, { capRaw: true });
ok(r.kind === "clean" && r.images.length === 2 && r.images.every((u) => u.startsWith("data:image")), "clean refs preferred, max 2");
ok(!r.images.some((u) => raw.includes(u)), "raw listing photos ignored when clean refs exist");
r = selectProductImagesForGrok({ selectedImages: raw, cleanProductImages: clean, useCleanRefsForGrok: false }, { capRaw: true });
ok(r.kind === "raw" && r.images.length === 2, "useCleanRefsForGrok:false falls back to raw, capped to 2");
r = selectProductImagesForGrok({ selectedImages: raw }, { capRaw: true });
assert.deepEqual(r.images, raw.slice(0, 2)); checks += 1;
r = selectProductImagesForGrok({ selectedImages: raw, cleanProductImages: [] }, { capRaw: false });
ok(r.images.length === 5, "non-scene modes keep all selected raw photos");
r = selectProductImagesForGrok({ selectedImages: raw, cleanProductImages: [{ id: "x", dataUrl: "https://not-data" }] }, { capRaw: true });
ok(r.kind === "raw", "invalid clean entries are ignored");
ok(grokRefSummary({ selectedImages: raw, cleanProductImages: clean }, { withCharacter: true }) === "Đang dùng: 2 ảnh SP sạch (OpenAI) + ảnh nhân vật", "summary for clean refs");
ok(grokRefSummary({ selectedImages: raw }, { capRaw: true }) === "Đang dùng: 2 ảnh SP gốc (nên tạo ảnh sạch ở Bước 2)", "summary for raw refs");

// 5. Wiring + UI integrity.
const bg = read("src/background.js");
ok(bg.includes('msg.type === "GENERATE_CLEAN_REFS"') && bg.includes("cleanProductImages,") && bg.includes("CHEAP_IMAGE_MODEL_FALLBACKS"), "background generates and saves clean refs");
ok(bg.includes('msg.type === "SET_CLEAN_REFS_PREFS"'), "toggle/clear handler present");
const grok = read("src/background/grok.js");
ok(grok.includes("selectProductImagesForGrok(project"), "grok.js uses selectProductImagesForGrok");
ok(grok.includes("usingCleanRefs ? {} :"), "clean data URLs never overwrite selectedImages");
const html = read("src/sidepanel.html");
for (const id of ["chk-use-clean-refs", "btn-generate-clean-refs", "btn-clear-clean-refs", "clean-ref-status", "clean-ref-preview", "grok-ref-summary"]) {
  ok(html.split('id="' + id + '"').length === 2, "HTML id " + id + " exists once");
}
ok(html.includes("Tạo 2 ảnh SP sạch (OpenAI)") && html.includes("Ảnh SP sạch gửi Grok (Tiết kiệm)"), "Step 2 labels");
ok(html.indexOf('id="image-grid"') < html.indexOf('id="clean-ref-card"'), "clean ref card sits below the image grid");
ok(JSON.parse(read("manifest.json")).version === "3.6.0" && JSON.parse(read("package.json")).version === "3.6.0", "version 3.6.0");

console.log("Clean product refs passed: " + checks + " checks.");
