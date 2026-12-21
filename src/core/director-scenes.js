/** v3.5.0 GPT API Director Mode: GPT plans 2–4 scenes and each scene becomes a short, positive Grok prompt. */

import { spokenSyllables } from "./grok-timing.js";
import {
  computeSceneDurationSeconds, splitPromptIntoThreeScenes, splitPromptIntoTwoScenes, parseStoryBeats,
} from "./split-scenes.js";

export const DIRECTOR_DEFAULT_ENVIRONMENT = "Bright, tidy home setting with a clean tabletop and soft natural daylight";
export const DIRECTOR_MIN_SCENES = 2;
export const DIRECTOR_MAX_SCENES = 4;

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

function wordCount(text) {
  return String(text || "").split(/\s+/).filter(Boolean).length;
}

/** System + user request for the Responses API. images: [{ dataUrl | url }]. */
export function buildDirectorPrompts(product = {}, options = {}) {
  const hasCharacter = options.hasCharacter !== false;
  const system = [
    "You are a top Vietnamese TikTok Shop affiliate video director. You plan short vertical product videos made of several separate single-shot Grok clips that are joined afterwards.",
    "Voice style: safe, friendly, conversational Vietnamese like the creator @linatran121 — the seller says \"em\", the viewers are \"các bác\" or \"anh em\". Open with a natural hook in the first 3 seconds, show real product proof (a visible feature or simple real use), and close with a warm invitation to tap the shopping cart (giỏ hàng).",
    "TikTok Shop compliance: no fake countdowns, no fake scarcity, no unverified free-shipping or discount claims, no swearing, no invented specs, no fake personal experience. Do not speak raw SKU or model codes (such as GD-ST20, XJ-900) aloud; call the item naturally (\"chiếc ấm này\", \"bộ nồi này\").",
    "Return STRICT JSON only (no prose outside the JSON), matching this shape:",
    JSON.stringify({
      rationale: "Short Vietnamese explanation of why N scenes fit this product",
      caption: "Vietnamese TikTok caption with 2-4 relevant hashtags",
      environment: "Short consistent English setting description shared across all scenes (e.g. Bright modern home kitchen counter with soft natural daylight)",
      scenes: [{
        index: 1,
        role: "presenter",
        label: "Mở hook",
        visual: "Concise positive English description of framing, subject, product placement, and 1 simple natural motion (25-45 words, positive filmmaking language only)",
        dialogue: "Natural Vietnamese spoken lines for this scene (~20-42 syllables)",
      }],
    }, null, 2),
    "Scene plan rules:",
    "- Pick 2, 3, or 4 scenes depending on the product's actual features: a simple product gets 2-3 scenes; a multi-feature appliance gets 3-4 scenes.",
    hasCharacter
      ? "- Alternate naturally between role \"presenter\" (the presenter from the uploaded character photo beside the product on the table/counter) and role \"closeup\" (tight product close-up with natural hands demonstrating a real visible feature, no presenter face). Scene 1 and the final CTA scene are usually presenter scenes."
      : "- No presenter character is available: use role \"closeup\" for every scene (product with natural hands only).",
    "- Every scene has ONE clear camera setup and ONE simple natural motion.",
    "- Keep each scene's Vietnamese dialogue around 20-42 syllables so it fits comfortably in 7-13 seconds on Grok.",
    "- Write every \"visual\" with positive filmmaking language only: describe what IS in the shot, never lists of prohibitions.",
    "- The last scene ends with the shopping-cart invitation. Labels are short Vietnamese role names such as \"Mở hook\", \"Cận SP\", \"Lợi ích\", \"Chốt CTA\".",
  ].join("\n");

  const facts = {
    title: clean(product.title || product.name),
    category: clean(product.categoryPath || product.categoryName || product.category),
    description: clean(product.descriptionRaw || product.description).slice(0, 2500),
    specs: clean(product.specs).slice(0, 800),
    price: clean(product.priceDisplay || product.price),
    environmentHint: clean(options.environment),
  };
  const content = [{ type: "input_text", text: "Plan the director scenes for this TikTok Shop product:\n" + JSON.stringify(facts, null, 2) }];
  if (options.sendImages !== false) {
    for (const img of (options.images || []).slice(0, 6)) {
      const url = img?.dataUrl || img?.url || (typeof img === "string" ? img : "");
      if (url) content.push({ type: "input_image", image_url: url, detail: "low" });
    }
  }
  return {
    model: options.model || "gpt-6.2-sol",
    input: [
      { role: "system", content: [{ type: "input_text", text: system }] },
      { role: "user", content },
    ],
  };
}

function settingPhrase(environment) {
  const env = clean(environment) || DIRECTOR_DEFAULT_ENVIRONMENT;
  return env.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/[.\s]+$/, "");
}

/** Short, positive Grok prompt for one director scene. */
export function buildCompactGrokScenePrompt(scene, context = {}) {
  const durationSec = Number(scene.durationSec) || 10;
  const role = scene.role === "closeup" ? "closeup" : "presenter";
  const index = Number(scene.index) || 1;
  const total = Number(context.totalScenes) || index;
  const env = settingPhrase(context.environment);
  const visual = clean(scene.visual).replace(/[.\s]+$/, "");
  const dialogue = clean(scene.dialogue).replace(/"/g, "'");
  const lines = [];
  lines.push(`Vertical 9:16 TikTok product video, ${durationSec} seconds, single continuous shot.`);
  if (role === "presenter") {
    lines.push(`Setting: ${env}. The presenter, matching the uploaded character photo, appears beside the product matching the attached product photo. ${visual}.`);
  } else {
    lines.push(`Setting: ${env}. Tight close-up of the product, matching the attached product photo, with natural hands only and voiceover narration. ${visual}.`);
  }
  if (index > 1) {
    lines.push(role === "presenter"
      ? "Keep the exact same setting, tabletop, soft daylight, exact same presenter and outfit, and exact product appearance from Scene 1."
      : "Keep the exact same setting, tabletop, soft daylight, and exact product appearance from Scene 1.");
  }
  lines.push(`Audio: Warm, natural Southern Vietnamese female voice speaking smoothly from start to finish with no background music: "${dialogue}"`);
  void total;
  return lines.join("\n");
}

function stripFences(text) {
  let t = String(text || "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return t;
}

function parseJsonLoose(text) {
  const t = stripFences(text);
  try { return JSON.parse(t); } catch { /* try repairs */ }
  const repaired = t
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/[\u201c\u201d]/g, '"');
  try { return JSON.parse(repaired); } catch { return null; }
}

function normalizeRole(role, index, total, hasCharacter) {
  if (hasCharacter === false) return "closeup";
  const r = String(role || "").toLowerCase();
  if (/close|cận|can|product|hands|b-?roll/.test(r)) return "closeup";
  if (/present|nhân vật|nhan vat|host|talk/.test(r)) return "presenter";
  return index === 1 || index === total ? "presenter" : "closeup";
}

function defaultLabel(index, total, role) {
  if (index === 1) return "Mở hook";
  if (index === total) return "Chốt CTA";
  return role === "closeup" ? "Cận SP" : "Lợi ích";
}

function splitDialogueInTwo(text) {
  const t = clean(text);
  const cuts = [];
  const re = /(?:[,;](?=\s)|[.!?…](?=\s))/g;
  let m;
  while ((m = re.exec(t))) cuts.push(m.index + 1);
  if (!cuts.length) {
    const words = t.split(" ");
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")].filter(Boolean);
  }
  const half = spokenSyllables(t) / 2;
  let best = cuts[0];
  for (const c of cuts) if (Math.abs(spokenSyllables(t.slice(0, c)) - half) < Math.abs(spokenSyllables(t.slice(0, best)) - half)) best = c;
  return [t.slice(0, best).trim(), t.slice(best).trim()].filter(Boolean);
}

function finalizeScenes(rawScenes, { environment, hasCharacter }) {
  let list = rawScenes.map((s) => ({ ...s }));
  // Clamp to 2–4 scenes.
  if (list.length === 1) {
    const parts = splitDialogueInTwo(list[0].dialogue);
    if (parts.length === 2) {
      list = [
        { ...list[0], dialogue: parts[0] },
        { ...list[0], dialogue: parts[1], role: hasCharacter === false ? "closeup" : "presenter", label: "Chốt CTA" },
      ];
    } else {
      list.push({ ...list[0], label: "Chốt CTA" });
    }
  }
  while (list.length > DIRECTOR_MAX_SCENES) {
    // Merge the two shortest neighbouring middle scenes.
    let at = 1;
    let bestLen = Infinity;
    for (let i = 1; i < list.length - 2; i += 1) {
      const len = spokenSyllables(list[i].dialogue) + spokenSyllables(list[i + 1].dialogue);
      if (len < bestLen) { bestLen = len; at = i; }
    }
    const merged = { ...list[at], dialogue: clean(list[at].dialogue + " " + list[at + 1].dialogue) };
    list.splice(at, 2, merged);
  }
  const total = list.length;
  return list.map((s, i) => {
    const index = i + 1;
    const role = normalizeRole(s.role, index, total, hasCharacter);
    const dialogue = clean(s.dialogue);
    const syllables = spokenSyllables(dialogue);
    const durationSec = computeSceneDurationSeconds(syllables);
    const scene = {
      index,
      role,
      label: clean(s.label) || defaultLabel(index, total, role),
      visual: clean(s.visual) || (role === "presenter"
        ? "Medium shot of the presenter smiling beside the product resting on the tabletop, gently turning it to show its front"
        : "Close-up of the product on the tabletop while natural hands gently show its visible detail"),
      dialogue,
      syllables,
      durationSec,
      includeCharacterPhotos: role === "presenter" && hasCharacter !== false,
    };
    scene.grokPrompt = buildCompactGrokScenePrompt(scene, { environment, totalScenes: total });
    scene.wordCount = wordCount(scene.grokPrompt);
    return scene;
  });
}

function summaryText(result) {
  const lines = [`GPT đạo diễn ${result.scenes.length} cảnh · ${result.totalSyllables} âm tiết · Tổng ~${result.totalDurationSec}s (${result.scenes.map((s) => s.durationSec + "s").join(" + ")})`];
  if (result.rationale) lines.push(result.rationale);
  for (const s of result.scenes) {
    lines.push("", `Cảnh ${s.index} · ${s.durationSec}s · ${s.label} (${s.role === "presenter" ? "Nhân vật" : "Cận SP"})`, s.grokPrompt);
  }
  return lines.join("\n");
}

function buildResult({ rationale, caption, environment, scenes, hasCharacter, source }) {
  const env = settingPhrase(environment);
  const finalScenes = finalizeScenes(scenes, { environment: env, hasCharacter });
  const result = {
    ok: finalScenes.length >= DIRECTOR_MIN_SCENES && finalScenes.every((s) => s.dialogue),
    rationale: clean(rationale),
    caption: String(caption || "").trim(),
    environment: env,
    scenes: finalScenes,
    totalSyllables: finalScenes.reduce((a, s) => a + s.syllables, 0),
    totalDurationSec: finalScenes.reduce((a, s) => a + s.durationSec, 0),
    source: source || "gpt",
  };
  result.masterSummary = summaryText(result);
  return result;
}

/** Parse GPT's director JSON (raw or ```json fenced) and normalize it. */
export function parseAndNormalizeDirectorResponse(rawText, { productName = "", hasCharacter = true } = {}) {
  const data = parseJsonLoose(rawText);
  if (!data || !Array.isArray(data.scenes)) {
    return { ok: false, error: "GPT không trả JSON đạo diễn hợp lệ.", scenes: [] };
  }
  const scenes = data.scenes
    .filter((s) => s && clean(s.dialogue))
    .map((s) => ({ role: s.role, label: s.label, visual: s.visual, dialogue: s.dialogue }));
  if (!scenes.length) return { ok: false, error: "JSON đạo diễn không có lời thoại.", scenes: [] };
  void productName;
  return buildResult({
    rationale: data.rationale,
    caption: data.caption,
    environment: data.environment,
    scenes,
    hasCharacter,
    source: "gpt",
  });
}

function masterBeats(masterPrompt) {
  const text = String(masterPrompt || "").replace(/\r\n?/g, "\n");
  const m = text.match(/\nVIDEO STORY\n([\s\S]*?)\n+CAMERA AND VISUAL STYLE\n/);
  if (!m) return [];
  return parseStoryBeats(m[1]).beats.filter((b) => b.speech.length).map((b) => ({
    dialogue: b.speech.join(" "),
    label: /^voiceover$/i.test(b.label) ? "Voiceover" : "Dialogue",
    visual: b.lines.filter((l) => l.trim() && !/^(Dialogue|Voiceover):/i.test(l.trim())).join(" "),
  }));
}

function positiveVisual(visual, role) {
  const v = clean(visual)
    .replace(/"[^"]*"/g, " ")
    .split(/(?<=\.)\s+/)
    .filter((sentence) => !/\b(no|never|avoid|don't|do not)\b/i.test(sentence) && !/[\u00C0-\u1EF9]/.test(sentence) && !/^the presenter speaks beside/i.test(sentence.trim()))
    .join(" ")
    .replace(/\bview \d+\b/gi, "")
    .replace(/\s+([.,])/g, "$1")
    .trim();
  if (v && wordCount(v) >= 5 && wordCount(v) <= 45) return v;
  return role === "presenter"
    ? "Medium shot of the presenter smiling beside the product resting on the tabletop, with a gentle natural gesture"
    : "Close-up of the product resting on the tabletop while natural hands gently show its visible detail";
}

/**
 * Fallback: derive 2–3 compact positive scenes from an existing V7 Master Prompt.
 */
export function buildCompactScenesFromMasterPrompt(masterPrompt, { hasCharacter = true } = {}) {
  const beats = masterBeats(masterPrompt);
  if (!beats.length) return { ok: false, error: "Master Prompt chưa có lời thoại.", scenes: [] };
  const totalSyl = beats.reduce((a, b) => a + spokenSyllables(b.dialogue), 0);
  let groups;
  if (beats.length >= 3 && totalSyl > 60) {
    const three = splitPromptIntoThreeScenes(masterPrompt, { autoDuration: true });
    if (three.ok) groups = [three.stats.scene1Lines, three.stats.scene2Lines, three.stats.scene3Lines];
  }
  if (!groups && beats.length >= 2) {
    const two = splitPromptIntoTwoScenes(masterPrompt);
    if (two.ok) groups = [two.stats.scene1Lines, two.stats.scene2Lines];
  }
  if (!groups) groups = [beats.map((b) => b.dialogue)];
  const envMatch = String(masterPrompt || "").match(/\nENVIRONMENT\n([\s\S]*?)\n+VIDEO STORY\n/);
  const envText = clean(envMatch?.[1] || "");
  const environment = envText && !/Choose a believable place/i.test(envText) && wordCount(envText) <= 30 ? envText : DIRECTOR_DEFAULT_ENVIRONMENT;
  const total = groups.length;
  const scenes = groups.map((lines, i) => {
    const index = i + 1;
    const role = hasCharacter === false ? "closeup" : (index === 1 || index === total ? "presenter" : "closeup");
    const first = beats.find((b) => lines.length && b.dialogue.includes(lines[0].slice(0, 20)));
    return {
      role,
      label: defaultLabel(index, total, role),
      visual: positiveVisual(first?.visual || "", role),
      dialogue: lines.join(" "),
    };
  });
  return buildResult({
    rationale: "",
    caption: "",
    environment,
    scenes,
    hasCharacter,
    source: "master_prompt",
  });
}

export function directorWordCount(text) {
  return wordCount(text);
}
