/** Offline V7 draft. Imported prompts and user-authored sections stay intact. */
import { buildAffiliateBrief } from "./product-parser.js";
import { formatUniversal, IDENTITY, MOTION_GUIDE, PRODUCT_VISIBILITY, REALISM } from "./universal.js";
import { STABLE_SHOT } from "./shot-motion.js";
import { extractCharacterPhotos } from "./character-photos.js";
import { MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE, SILENT_PRESENTER_RULE } from "./video-quality.js";

export async function loadMasterTemplate() {
  try {
    const url = chrome.runtime.getURL("templates/master-v7.json");
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Build a draft master prompt from product + character + optional template.
 * Returns markdown string. Timeline dialogue filled only if template provides slots
 * or analysis/videos from ChatGPT import are passed in.
 */
export function buildLocalDraft({ product, character, config = {}, importedVideo = null, template = null }) {
  const duration = config.duration || 15;
  const voice = config.voice || "south";
  const p = product || {};

  if (importedVideo?.masterPrompt) {
    return {
      masterPrompt: importedVideo.masterPrompt,
      caption: importedVideo.caption || "",
      coverTitle: importedVideo.coverTitle || "",
      coverPrompt: importedVideo.coverPrompt || "",
      hook: importedVideo.hook || "",
      timeline: importedVideo.timeline || [],
      source: "chatgpt_import",
    };
  }

  const sections = template?.sections || {};
  const brief = buildAffiliateBrief(p);
  const face = !["hands", "pov", "product"].includes(config.format) && extractCharacterPhotos(character).length > 0;
  const role = face ? [character.characterLock || character.lock || template?.characterLock,
    "Keep the uploaded presenter's identity. Choose natural expressions and gestures for the story.",
    config.outfit || "Choose clothing suited to the activity."].filter(Boolean).join("\n")
    : config.format === "product" ? "No person and no hands. Voice-over only." : "Hands-only UGC. No face. Voice-over only.";
  const timeline = sections.videoTimeline || defaultTimelineSkeleton(duration, p.title || "sản phẩm này", brief);
  const masterPrompt = formatUniversal([
    `Create a complete ${duration}-second vertical 9:16 Vietnamese TikTok Shop affiliate video in one generation.`,
    [p.title, config.skuName && "Selected SKU: " + config.skuName, sections.productIdentity, IDENTITY].filter(Boolean).join("\n"),
    "Infer the audience and useful everyday context from this specific product and the spoken lines. Design an original creator story around the strongest visible benefit.",
    role,
    config.environment || template?.environment || "Choose a credible location, time, light and props for that story. Keep them consistent.",
    timeline,
    sections.cameraAndEditing || "Choose movement and editing suited to the item, its scale and the rhythm of the story.",
    sections.audio || `Use a young Vietnamese female voice (${voice === "south" ? "Southern Vietnamese accent" : voice}). Shape emphasis, pitch and pace around each sentence. Speak each line exactly once. Use natural location sound and no music.`,
    [PRODUCT_VISIBILITY, MOTION_GUIDE, MULTI_SHOT_RULE, PHYSICS_NO_SELF_MOVE_RULE, NO_TEXT_MORPH_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE, !"hands pov product".split(" ").includes(config.format) && extractCharacterPhotos(character).length > 0 && SILENT_PRESENTER_RULE, REALISM, STABLE_SHOT, sections.physicalRealism, sections.contentCompliance, "No fake experience, subtitles, price overlays, promotional graphics or watermarks."].filter(Boolean).join("\n"),
  ]);

  const captionBits = [brief.angle || p.title || "", ...brief.hashtags.slice(0, 8)];
  return {
    masterPrompt,
    caption: captionBits.filter(Boolean).join(" "),
    coverTitle: (p.title || "").slice(0, 40),
    coverPrompt: "",
    hook: brief.angle || "",
    timeline: [],
    source: "local_template",
    duration, format: face ? "hybrid" : config.format === "product" ? "product" : "hands",
    note: "Bản nháp V7 ngoại tuyến. Kiểm tra lời thoại trước khi gửi.",
  };
}

function quoteLine(text, fallback) {
  const t = String(text || fallback || "").replace(/\s+/g, " ").trim();
  return t.length > 90 ? `${t.slice(0, 87)}…` : t;
}

function defaultTimelineSkeleton(duration, productName, brief) {
  const d = Number(duration) || 15;
  const a = Math.min(4, Math.floor(d * 0.15));
  const b = Math.min(a + 8, Math.floor(d * 0.45));
  const c = Math.min(b + 10, Math.floor(d * 0.75));
  const open = quoteLine(brief?.angle, productName);
  const mid = quoteLine(brief?.points?.[0], productName);
  const fact = brief?.facts?.[0] ? `${brief.facts[0].label}: ${brief.facts[0].value}` : "";
  const detail = quoteLine(fact || brief?.points?.[1], "đúng như trên ảnh");
  return [
    `0–${a} seconds — Introduce the selected item in a setting that reveals its purpose.`,
    'Voiceover:', `"${open}"`,
    `${a}–${b} seconds — Reveal one verified detail that explains the line. Let the viewer see it clearly in a steady frame.`,
    'Voiceover:', `"${mid}"`,
    `${b}–${c} seconds — Show a distinct use or finished result for this idea, keeping the selected item in view.`,
    'Voiceover:', `"${detail}"`,
    `${c}–${d} seconds — End with an inviting view of the same item.`,
    'Voiceover:', '"Ai cần thì xem giỏ hàng bên dưới nha."',
  ].join("\n");
}
