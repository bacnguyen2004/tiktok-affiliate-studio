/**
 * Manual ChatGPT workflow: build paste bundle + parse JSON import.
 * Does NOT automate ChatGPT Web or use unofficial APIs.
 */

import { buildAffiliateBrief } from "./product-parser.js";
import { PRESENTER_GOALS, webInstructions } from "./universal.js";
import { voiceWritingGuide } from "./sales-voice.js";
import { voiceExamplesBlock } from "./content-engine.js";
import { extractCharacterPhotos } from "./character-photos.js";

export const CHATGPT_JSON_SCHEMA_HINT = `{
  "productId": "",
  "analysis": {
    "productName": "",
    "category": "",
    "sellingPoints": [],
    "verifiedSpecifications": [],
    "riskWarnings": []
  },
  "videos": [
    {
      "variant": 1,
      "duration": 15,
      "concept": "",
      "hookType": "saving",
      "hook": "",
      "masterPrompt": "",
      "timeline": [
        { "start": 0, "end": 4, "visual": "", "dialogue": "" }
      ],
      "voiceScript": "",
      "coverTitle": "",
      "coverPrompt": "",
      "caption": "",
      "hashtags": []
    }
  ]
}`;

export function buildChatGptBundle(project, character, config = {}) {
  const duration = Number(config.duration) === 30 ? 30 : 15;
  if (["hands", "product", "pov"].includes(config.format)) character = null;
  const p = project?.product || {};
  const selected = project?.selectedImages || p.selectedImages || [];
  const lines = [
    "# TikTok Affiliate Studio — yêu cầu phân tích sản phẩm",
    "",
    "Hãy phân tích sản phẩm và trả về **DUY NHẤT một khối JSON** đúng schema bên dưới (không markdown giải thích ngoài JSON).",
    "",
    "## Schema",
    "```json",
    CHATGPT_JSON_SCHEMA_HINT.replace('"duration": 15', '"duration": ' + duration),
    "```",
    duration === 30 && "Trong JSON thay số minh họa 30 ở duration bằng thời lượng đọc thực tế. Dùng cùng số giây ở cuối timeline và trong VIDEO OBJECTIVE.",
    "",
    "## Quy tắc riêng cho giá trị videos[].masterPrompt trong JSON",
    webInstructions(duration),
    voiceWritingGuide(duration),
    config.pricePhrase ? "Giữ nguyên cụm giá đã duyệt " + config.pricePhrase : "Không nêu giá.",
    config.skuName ? "SKU đã chọn " + config.skuName : "Chỉ dùng đặc điểm chung đã xác nhận.",
    config.environment && "Chosen setting: " + config.environment,
    config.voiceStyle && "Voice preferences: " + config.voiceStyle,
    voiceExamplesBlock(config.voiceSamples),
    duration === 30 && character ? PRESENTER_GOALS : "",
    character ? (config.outfit && "Chosen outfit: " + config.outfit)
      : config.format === "hands" ? "Only hands and forearms. Voiceover only."
      : config.format === "product" ? "No person or hands. Voiceover only." : "No on-camera presenter. Voiceover only.",
    "",
    "## Sản phẩm",
    `- productId: ${p.productId || project?.productId || ""}`,
    `- title: ${p.title || ""}`,
    `- brand: ${p.brand || ""}`,
    `- shop: ${p.seller || ""}`,
    `- priceDisplay: ${p.priceDisplay || p.price || ""}`,
    `- sold: ${p.sold || ""}`,
    `- rating: ${p.rating || ""}`,
    `- pageUrl: ${p.pageUrl || ""}`,
    "",
    "### Brief video (chỉ câu có trên trang — không thêm công dụng)",
    buildAffiliateBrief(p).script || "(trống)",
    "",
    "### Mô tả gốc",
    p.descriptionRaw || p.description || "(trống)",
    p.specs || "",
    "",
    "### SKU",
    ...(Array.isArray(p.skus) && p.skus.length
      ? p.skus.slice(0, 20).map((s) => `- ${s.name || s.id}: ${s.price || ""}`)
      : ["(không)"]),
    "",
    `## Ảnh tham chiếu đã chọn (${selected.length})`,
    "Upload các ảnh này kèm prompt. URL:",
    ...selected.map((u, i) => `${i + 1}. ${u}`),
    "",
  ];

  if (character) {
    lines.push(
      "## Nhân vật (Character Lock)",
      `- id: ${character.id}`,
      `- name: ${character.name || ""}`,
      character.characterLock || character.lock || "(chưa có Character Lock — dùng nữ miền Nam UGC mặc định)",
      `- Ảnh đại diện đã lưu: ${extractCharacterPhotos(character).length}. Attach tay các file char_01.jpg… trong images/character/ (cùng người, không đổi mặt).`,
      ""
    );
  }

  return lines.join("\n");
}

/**
 * Extract JSON object from model output (raw or fenced).
 */
export function parseChatGptJson(raw) {
  const text = String(raw || "").trim();
  if (!text) return { ok: false, error: "empty" };

  const candidates = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());
  candidates.push(text);

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));

  let lastErr = "invalid_json";
  for (const c of candidates) {
    try {
      const data = JSON.parse(c);
      if (!data || typeof data !== "object") {
        lastErr = "not_object";
        continue;
      }
      if (!Array.isArray(data.videos) && !data.masterPrompt && !data.analysis) {
        lastErr = "missing_videos_or_prompt";
        // still accept if it looks useful
      }
      return { ok: true, data };
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  return { ok: false, error: lastErr, raw: text.slice(0, 2000) };
}
