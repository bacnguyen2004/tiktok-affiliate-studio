/** v3.7.0 GPT Director — multi-shot clips.
 * GPT plans 2–4 Grok CLIPS (~6–12s each, usually ~8s). Each clip holds usually 2 visual SHOTS
 * (3–5s each) joined by one clean hard cut, so viewers see 3–8 distinct shots in a ~15–30s video.
 * Voiceover pacing targets ~3.8–4.0 spoken syllables/second (fast, punchy TikTok affiliate sales pace).
 */

import { spokenSyllables } from "./grok-timing.js";
import {
  computeClipDurationSeconds, DIRECTOR_CLIP_MIN_SECONDS, DIRECTOR_CLIP_MAX_SECONDS, DIRECTOR_CLIP_SYLLABLES_PER_SECOND,
} from "./grok-timing.js";
import { splitPromptIntoThreeScenes, splitPromptIntoTwoScenes, parseStoryBeats } from "./split-scenes.js";

export const DIRECTOR_DEFAULT_ENVIRONMENT = "Bright, tidy home setting with a clean tabletop and soft natural daylight";
export const DIRECTOR_MIN_SCENES = 2;
export const DIRECTOR_MAX_SCENES = 4;
export const DIRECTOR_MIN_SHOTS = 3;
export const DIRECTOR_MAX_SHOTS = 8;
export const DIRECTOR_MAX_SHOTS_PER_CLIP = 3;
export { computeClipDurationSeconds, DIRECTOR_CLIP_MIN_SECONDS, DIRECTOR_CLIP_MAX_SECONDS, DIRECTOR_CLIP_SYLLABLES_PER_SECOND };

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

function wordCount(text) {
  return String(text || "").split(/\s+/).filter(Boolean).length;
}

/** System + user request for the Responses API. images: [{ dataUrl | url }]. */
export function buildDirectorPrompts(product = {}, options = {}) {
  const hasCharacter = options.hasCharacter !== false;
  const system = [
    "You are a top Vietnamese TikTok Shop affiliate video director. You plan fast-paced vertical product videos. Separate two ideas:",
    "- GROK CLIPS (\"scenes\"): 2 to 4 separate video generations on Grok, about 7-10 seconds each (6-12 allowed), joined afterwards.",
    "- VISUAL SHOTS (\"shots\"): the camera angles/beats the viewer actually sees, usually 2 distinct shots per Grok clip (3-5 seconds each), 3-8 shots in total. The picture changes every 3-5 seconds so the video never feels slow.",
    "Target pacing guide (fast TikTok affiliate sales voiceover, about 3.8-4.2 spoken Vietnamese syllables per second):",
    "- ~15s: 2 Grok clips, 3-4 shots, 55-65 syllables total.",
    "- ~20s: 2-3 Grok clips, 4-5 shots, 75-85 syllables total.",
    "- ~24s: 3 Grok clips x 8s, 5-6 shots, 85-100 syllables total.",
    "- ~30s: 3-4 Grok clips x 8-10s, 6-8 shots, 105-125 syllables total.",
    "Pick the total duration, clip count and shots that fit the product's real visible features. Each clip's dialogue must fit its seconds at ~3.9 syllables/second (e.g. an 8s clip carries about 28-33 syllables) so Grok neither rushes nor leaves a silent tail.",
    "Example structure for a 24s kettle video (3 clips x 8s = 6 shots):",
    "- Clip 1: Shot 1 (0-3s) presenter appears with a need/pain-point hook -> Shot 2 (3-8s) close-up of product design and colour.",
    "- Clip 2 (product only): Shot 3 (0-4s) hands lift the kettle off its base -> Shot 4 (4-8s) close-up of the indicator light / key detail.",
    "- Clip 3: Shot 5 (0-4s) real use demo (pouring hot water for tea) -> Shot 6 (4-8s) presenter with the product, shopping-cart CTA.",
    "Screen time: the presenter appears only about 20-30% of the total runtime (opening hook and closing CTA); the product fills about 70-80% (close-ups, hands-on demos, visible proof of features). Every shot has its own purpose and action.",
    "Hook: Shot 1 must be a punchy hook based on a real need, problem or curiosity (e.g. \"Sáng nào cũng phải đun nước mấy lần thì các bác xem cái ấm này nha\"). Never open with weak generic compliments such as \"vừa xinh vừa tiện\" or \"em mê nhất cái dáng\".",
    "Voice: ONE warm, natural, energetic Southern Vietnamese female voice like the creator @linatran121 through every clip — the seller says \"em\", the viewers are \"các bác\" or \"anh em\". The last shot ends with a natural TikTok Shop invitation to tap the shopping cart (giỏ hàng).",
    "TikTok Shop compliance: no fake countdowns, no fake scarcity, no unverified free-shipping or discount claims, no swearing, no invented specs, no fake personal experience. Do not speak raw SKU or model codes (such as GD-ST20, XJ-900) aloud; call the item naturally (\"chiếc ấm này\", \"bộ nồi này\").",
    "Return STRICT JSON only (no prose outside the JSON), matching this shape:",
    JSON.stringify({
      rationale: "Short Vietnamese explanation of the chosen duration, Grok clips and shots",
      caption: "Vietnamese TikTok caption with 2-4 relevant hashtags",
      environment: "Short consistent English setting description shared across all clips (e.g. Bright modern home kitchen counter with soft natural daylight)",
      scenes: [{
        index: 1,
        role: "presenter",
        label: "Mở hook",
        dialogue: "Natural Vietnamese spoken lines for this whole clip (~24-40 syllables)",
        shots: [
          { timeRange: "0-3s", subject: "presenter", actionVi: "Nhân vật mở hook theo nhu cầu", angleEn: "Medium shot of the presenter beside the product, speaking to camera with a friendly gesture" },
          { timeRange: "3-8s", subject: "product", actionVi: "Cận thiết kế & màu sắc", angleEn: "Close-up of the product design and colour as a hand slowly turns it" },
        ],
        grokPrompt: "Optional: concise positive English Grok prompt for this clip (~80-130 words) describing its 2 shots with one clean hard cut",
      }],
    }, null, 2),
    "Shot rules:",
    "- Each clip has usually 2 shots (1-3 allowed). timeRange values are relative to the clip start and cover the clip without gaps (e.g. \"0-4s\", \"4-8s\"). Each shot lasts 3-5 seconds.",
    "- subject is \"presenter\" (the presenter from the uploaded character photo is visible), \"hands\" (natural hands operating the product, no face) or \"product\" (product close-up).",
    "- actionVi is a short Vietnamese description of what the viewer sees (3-8 words). angleEn is a concise positive English description of framing, subject and one simple natural motion.",
    hasCharacter
      ? "- role is \"presenter\" when at least one shot of the clip shows the presenter, otherwise \"closeup\". Usually Clip 1 starts with the presenter and the last clip ends with the presenter + CTA; the middle clips are product/hands shots."
      : "- No presenter character is available: use subject \"hands\" or \"product\" and role \"closeup\" for every shot and clip.",
    "- Labels are short Vietnamese names such as \"Mở hook\", \"Cận SP\", \"Thao tác\", \"Dùng thật\", \"Chốt CTA\".",
    "grokPrompt rules (if you write it):",
    "- 80-130 English words, positive filmmaking language only (describe what IS in the shot, never lists of prohibitions).",
    "- Start with \"Vertical 9:16 TikTok product video, Ns, 2 shots with one clean hard cut.\" then \"Setting: ...\".",
    "- Describe each shot on its own timed line, e.g. \"0-4s: ...\" then \"Hard cut at 4s.\" then \"4-8s: ...\". The product must match the attached product photo; the presenter (only in presenter shots) matches the uploaded character photo.",
    "- Keep the same setting, lighting and exact product appearance across clips, and end with: Audio: Warm, natural Southern Vietnamese female voice speaking smoothly from start to finish with no background music: \"<dialogue>\".",
  ].join("\n");

  const facts = {
    title: clean(product.title || product.name),
    category: clean(product.categoryPath || product.categoryName || product.category),
    description: clean(product.descriptionRaw || product.description).slice(0, 2500),
    specs: clean(product.specs).slice(0, 800),
    price: clean(product.priceDisplay || product.price),
    environmentHint: clean(options.environment),
  };
  const content = [{ type: "input_text", text: "Plan the multi-shot Grok clips for this TikTok Shop product:\n" + JSON.stringify(facts, null, 2) }];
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

function fmtSec(n) {
  const r = Math.round(Number(n) * 10) / 10;
  return Number.isInteger(r) ? String(r) : String(r);
}

// ---------------------------------------------------------------------------
// Shots
// ---------------------------------------------------------------------------

function normalizeSubject(subject, text, hasCharacter) {
  const s = String(subject || "").toLowerCase();
  const t = String(text || "").toLowerCase();
  if (hasCharacter !== false) {
    if (/present|nhân vật|nhan vat|host|character|creator|face|talk/.test(s)) return "presenter";
    if (!s && /presenter|character photo|nhân vật/.test(t) && !/no presenter|without the presenter/.test(t)) return "presenter";
  }
  if (/hand|tay/.test(s) || (!s && /\bhands?\b/.test(t))) return "hands";
  return "product";
}

function parseRange(range) {
  const m = String(range || "").replace(/,/g, ".").match(/(\d+(?:\.\d+)?)\s*(?:s|giây)?\s*[-–—~]\s*(\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return b > a ? [a, b] : null;
}

function defaultShotText(subject, index, total, clipIndex, clipTotal) {
  if (subject === "presenter") {
    if (clipIndex === clipTotal && index === total - 1) return { vi: "Nhân vật cùng sản phẩm, chốt CTA", en: "Medium shot of the presenter smiling beside the product, warmly inviting viewers" };
    return { vi: "Nhân vật mở hook theo nhu cầu", en: "Medium shot of the presenter beside the product, speaking to camera" };
  }
  if (subject === "hands") return { vi: "Tay thao tác với sản phẩm", en: "Close-up of natural hands operating the product" };
  return { vi: "Cận chi tiết sản phẩm", en: "Close-up of the product design, colour and details" };
}

/** Evenly split a clip into n shots, rounded to whole seconds. */
function evenRanges(durationSec, n) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = Math.round((durationSec * i) / n);
    const b = i === n - 1 ? durationSec : Math.round((durationSec * (i + 1)) / n);
    out.push([a, Math.max(a + 1, b)]);
  }
  return out;
}

/**
 * Normalize a clip's shots to 1–3 items with clean clip-relative time ranges.
 * When GPT omits shots, synthesize 2 beats (presenter → product for presenter clips, hands → detail for close-ups).
 */
export function normalizeClipShots(rawShots, clip) {
  const durationSec = Number(clip.durationSec) || 8;
  const hasCharacter = clip.hasCharacter !== false;
  let list = Array.isArray(rawShots) ? rawShots.filter((s) => s && (typeof s === "string" || typeof s === "object")) : [];
  list = list.map((s) => (typeof s === "string" ? { actionVi: "", angleEn: s } : s));
  let synthesized = false;
  let gptEnd = 0;
  if (!list.length) {
    synthesized = true;
    const presenterClip = clip.role === "presenter" && hasCharacter;
    const isFirst = clip.index === 1;
    const isLast = clip.index === clip.total;
    const visual = clean(clip.visual);
    if (presenterClip && isLast && clip.total > 1) {
      list = [
        { subject: "product", actionVi: "Dùng thật sản phẩm", angleEn: visual || "" },
        { subject: "presenter" },
      ];
    } else if (presenterClip) {
      list = [
        { subject: "presenter", angleEn: visual || "" },
        { subject: "product" },
      ];
    } else {
      list = [
        { subject: "hands", angleEn: visual || "" },
        { subject: "product" },
      ];
    }
    void isFirst;
  }
  if (list.length > DIRECTOR_MAX_SHOTS_PER_CLIP) list = list.slice(0, DIRECTOR_MAX_SHOTS_PER_CLIP);
  const n = list.length;
  const parsed = list.map((s) => parseRange(s.timeRange || s.time || s.range));
  // Use GPT's shot proportions when its ranges are ordered and contiguous; rescale them to the
  // clip's computed seconds (GPT may plan 8s while the syllable timing gives 7s or 9s).
  let useParsed = parsed.every(Boolean);
  if (useParsed) {
    for (let i = 0; i < n; i += 1) {
      const [a, b] = parsed[i];
      if (b - a < 1.5) useParsed = false;
      if (i > 0 && Math.abs(a - parsed[i - 1][1]) > 0.6) useParsed = false;
    }
    if (parsed[0][0] > 0.6) useParsed = false;
  }
  let ranges;
  if (useParsed) {
    gptEnd = parsed[n - 1][1];
    const cuts = [0];
    for (let i = 0; i < n - 1; i += 1) cuts.push(Math.round((parsed[i][1] / gptEnd) * durationSec));
    cuts.push(durationSec);
    ranges = [];
    for (let i = 0; i < n; i += 1) ranges.push([cuts[i], Math.max(cuts[i] + 1, cuts[i + 1])]);
    if (ranges.some(([a, b]) => b - a < 2.5)) { useParsed = false; ranges = evenRanges(durationSec, n); }
  } else {
    ranges = evenRanges(durationSec, n);
  }
  return list.map((s, i) => {
    const subject = normalizeSubject(s.subject || s.role, (s.angleEn || "") + " " + (s.visual || ""), hasCharacter);
    const def = defaultShotText(subject, i, n, clip.index, clip.total);
    const angleEn = clean(s.angleEn || s.visual || s.description).replace(/[.\s]+$/, "") || def.en;
    const actionVi = clean(s.actionVi || s.action || s.descriptionVi || s.label) || def.vi;
    const [a, b] = ranges[i];
    const shot = {
      index: i + 1,
      startSec: a,
      endSec: b,
      timeRange: fmtSec(a) + "-" + fmtSec(b) + "s",
      timeLabel: fmtSec(a) + "–" + fmtSec(b) + "s",
      subject,
      actionVi,
      angleEn,
      ...(synthesized ? { synthesized: true } : {}),
    };
    if (useParsed && gptEnd) { shot.gptStartSec = parsed[i][0]; shot.gptEndSec = parsed[i][1]; }
    return shot;
  });
}

function shotHasPresenter(shot) {
  return shot.subject === "presenter";
}

/** Short, positive multi-shot Grok prompt for one director clip. */
export function buildCompactGrokScenePrompt(scene, context = {}) {
  const durationSec = Number(scene.durationSec) || 8;
  const index = Number(scene.index) || 1;
  const total = Number(context.totalScenes) || index;
  const env = settingPhrase(context.environment);
  const dialogue = clean(scene.dialogue).replace(/"/g, "'");
  const shots = Array.isArray(scene.shots) && scene.shots.length
    ? scene.shots
    : normalizeClipShots(null, { ...scene, index, total, durationSec, hasCharacter: context.hasCharacter });
  const anyPresenter = shots.some(shotHasPresenter);
  const lines = [];
  lines.push("Vertical 9:16 TikTok video, " + durationSec + "s" + (shots.length > 1 ? ", " + shots.length + " shots, hard cut" + (shots.length > 2 ? "s" : "") : "") + ".");
  lines.push(env + ". Product as in the attached product photo." + (anyPresenter ? " Presenter as in the uploaded character photo." : ""));
  shots.forEach((shot, i) => {
    if (i > 0) lines.push("Hard cut at " + fmtSec(shot.startSec) + "s.");
    let lead;
    if (shot.subject === "presenter") lead = "Presenter + product";
    else if (shot.subject === "hands") lead = "Hands only, voiceover";
    else lead = "Product close-up, voiceover";
    const angle = clean(shot.angleEn).replace(/[.\s]+$/, "");
    lines.push(shot.timeRange.replace("-", "–") + ": " + lead + ". " + angle + ".");
  });
  if (index > 1) {
    lines.push(anyPresenter
      ? "Same setting, presenter and product as Clip 1."
      : "Same setting and product as Clip 1.");
  }
  lines.push("Audio: Warm Southern Vietnamese female voice, no music: \"" + dialogue + "\"");
  void total;
  return lines.join("\n");
}

/** Use GPT's own grokPrompt only when it is concise, describes every shot timing and carries the exact dialogue. */
function usableGptPrompt(raw, scene) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const wc = wordCount(text);
  if (wc < 60 || wc > 140) return "";
  if (!text.includes(clean(scene.dialogue))) return "";
  if (!/Southern Vietnamese female voice/i.test(text)) return "";
  if (/\b(NEVER|avoid|ESSENTIAL REQUIREMENTS)\b/.test(text)) return "";
  const shots = scene.shots || [];
  if (shots.length > 1) {
    for (const s of shots) {
      const a = fmtSec(s.startSec);
      const b = fmtSec(s.endSec);
      const re = new RegExp("(^|\\n)\\s*" + a.replace(".", "[.,]") + "\\s*s?\\s*[-–—]\\s*" + b.replace(".", "[.,]") + "\\s*s?\\s*:", "i");
      if (!re.test(text)) return "";
    }
    if (!/hard cut/i.test(text)) return "";
  }
  if (!scene.includeCharacterPhotos && /character photo/i.test(text)) return "";
  // Timings must match the clip's computed seconds (GPT may have planned a different length).
  const last = shots[shots.length - 1];
  if (last && last.gptEndSec != null && Math.abs(last.gptEndSec - scene.durationSec) > 0.01) return "";
  const head = text.match(/(\d+)\s*seconds?/i);
  if (head && Number(head[1]) !== Number(scene.durationSec)) return "";
  return text;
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
  // Clamp to 2–4 Grok clips.
  if (list.length === 1) {
    const parts = splitDialogueInTwo(list[0].dialogue);
    const shots = Array.isArray(list[0].shots) ? list[0].shots : null;
    if (parts.length === 2) {
      list = [
        { ...list[0], dialogue: parts[0], shots: shots && shots.length > 2 ? shots.slice(0, Math.ceil(shots.length / 2)) : shots },
        { ...list[0], dialogue: parts[1], role: hasCharacter === false ? "closeup" : "presenter", label: "Chốt CTA", shots: shots && shots.length > 2 ? shots.slice(Math.ceil(shots.length / 2)) : null, grokPrompt: "" },
      ];
    } else {
      list.push({ ...list[0], label: "Chốt CTA", shots: null, grokPrompt: "" });
    }
  }
  while (list.length > DIRECTOR_MAX_SCENES) {
    // Merge the two shortest neighbouring middle clips.
    let at = 1;
    let bestLen = Infinity;
    for (let i = 1; i < list.length - 2; i += 1) {
      const len = spokenSyllables(list[i].dialogue) + spokenSyllables(list[i + 1].dialogue);
      if (len < bestLen) { bestLen = len; at = i; }
    }
    const a = Array.isArray(list[at].shots) ? list[at].shots : [];
    const b = Array.isArray(list[at + 1].shots) ? list[at + 1].shots : [];
    const merged = { ...list[at], dialogue: clean(list[at].dialogue + " " + list[at + 1].dialogue), shots: a.length || b.length ? [...a, ...b].slice(0, DIRECTOR_MAX_SHOTS_PER_CLIP) : null, grokPrompt: "" };
    list.splice(at, 2, merged);
  }
  const total = list.length;
  return list.map((s, i) => {
    const index = i + 1;
    let role = normalizeRole(s.role, index, total, hasCharacter);
    const dialogue = clean(s.dialogue);
    const syllables = spokenSyllables(dialogue);
    const durationSec = computeClipDurationSeconds(syllables);
    const shots = normalizeClipShots(s.shots, { role, visual: s.visual, index, total, durationSec, hasCharacter });
    const presenterShots = shots.filter(shotHasPresenter).length;
    // Character photos only when a shot of this clip actually shows the presenter.
    if (hasCharacter !== false && Array.isArray(s.shots) && s.shots.length) role = presenterShots ? "presenter" : "closeup";
    const includeCharacterPhotos = presenterShots > 0 && hasCharacter !== false;
    const scene = {
      index,
      role: includeCharacterPhotos ? "presenter" : "closeup",
      label: clean(s.label) || defaultLabel(index, total, role),
      visual: clean(s.visual) || shots.map((x) => x.angleEn).join(" "),
      dialogue,
      syllables,
      durationSec,
      shots,
      shotCount: shots.length,
      includeCharacterPhotos,
    };
    scene.grokPrompt = usableGptPrompt(s.grokPrompt, scene) || buildCompactGrokScenePrompt(scene, { environment, totalScenes: total, hasCharacter });
    scene.wordCount = wordCount(scene.grokPrompt);
    return scene;
  });
}

/** Ensure scenes saved by older versions (v3.5/v3.6, one shot per scene) get 2-beat shot metadata for display. */
export function withClipShots(scenes, { hasCharacter = true } = {}) {
  const list = Array.isArray(scenes) ? scenes : [];
  const total = list.length;
  return list.map((s, i) => {
    if (Array.isArray(s.shots) && s.shots.length && s.shots.every((x) => x && x.timeLabel && x.actionVi)) return s;
    const shots = normalizeClipShots(s.shots, { ...s, index: i + 1, total, hasCharacter: hasCharacter && s.includeCharacterPhotos !== false ? true : s.role === "presenter" });
    return { ...s, shots, shotCount: shots.length };
  });
}

export function directorPlanStats(scenes) {
  const sc = Array.isArray(scenes) ? scenes : [];
  const totalSyllables = sc.reduce((a, s) => a + (s.syllables || spokenSyllables(s.dialogue)), 0);
  const totalDurationSec = sc.reduce((a, s) => a + (s.durationSec || 0), 0);
  const totalShots = sc.reduce((a, s) => a + (Array.isArray(s.shots) ? s.shots.length : 1), 0);
  let presenterSec = 0;
  for (const s of sc) {
    for (const sh of s.shots || []) if (sh.subject === "presenter") presenterSec += Math.max(0, (sh.endSec || 0) - (sh.startSec || 0));
  }
  return {
    clipCount: sc.length,
    totalShots,
    totalSyllables,
    totalDurationSec,
    syllablesPerSecond: totalDurationSec ? Math.round((totalSyllables / totalDurationSec) * 10) / 10 : 0,
    presenterShare: totalDurationSec ? Math.round((presenterSec / totalDurationSec) * 100) : 0,
  };
}

function summaryText(result) {
  const st = directorPlanStats(result.scenes);
  const lines = ["GPT đạo diễn · " + st.clipCount + " clip Grok · " + st.totalShots + " góc quay · ~" + st.totalDurationSec + "s · " + st.totalSyllables + " âm tiết (~" + st.syllablesPerSecond + " âm tiết/s)"];
  if (result.rationale) lines.push(result.rationale);
  for (const s of result.scenes) {
    lines.push("", "Clip " + s.index + " · " + s.durationSec + "s · " + s.label + " (" + (s.includeCharacterPhotos ? "Nhân vật" : "Cận SP") + ") · " + s.shotCount + " góc");
    for (const sh of s.shots) lines.push("  " + sh.timeLabel + ": " + sh.actionVi);
    lines.push("", s.grokPrompt);
  }
  return lines.join("\n");
}

function buildResult({ rationale, caption, environment, scenes, hasCharacter, source }) {
  const env = settingPhrase(environment);
  const finalScenes = finalizeScenes(scenes, { environment: env, hasCharacter });
  const st = directorPlanStats(finalScenes);
  const result = {
    ok: finalScenes.length >= DIRECTOR_MIN_SCENES && finalScenes.every((s) => s.dialogue),
    rationale: clean(rationale),
    caption: String(caption || "").trim(),
    environment: env,
    scenes: finalScenes,
    totalSyllables: st.totalSyllables,
    totalDurationSec: st.totalDurationSec,
    totalShots: st.totalShots,
    syllablesPerSecond: st.syllablesPerSecond,
    source: source || "gpt",
    schema: "multi-shot-v3.7",
  };
  result.masterSummary = summaryText(result);
  return result;
}

/** Parse GPT's director JSON (raw or fenced) and normalize it. Alias: normalizeDirectorPlan. */
export function parseAndNormalizeDirectorResponse(rawText, { productName = "", hasCharacter = true } = {}) {
  const data = parseJsonLoose(rawText);
  const rawScenes = data && (Array.isArray(data.scenes) ? data.scenes : Array.isArray(data.clips) ? data.clips : null);
  if (!rawScenes) {
    return { ok: false, error: "GPT không trả JSON đạo diễn hợp lệ.", scenes: [] };
  }
  const scenes = rawScenes
    .filter((s) => s && clean(s.dialogue || s.voiceover))
    .map((s) => ({ role: s.role, label: s.label, visual: s.visual, dialogue: s.dialogue || s.voiceover, shots: s.shots, grokPrompt: s.grokPrompt }));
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

export const normalizeDirectorPlan = parseAndNormalizeDirectorResponse;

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
  if (v && wordCount(v) >= 5 && wordCount(v) <= 30) return v;
  return role === "presenter"
    ? "Medium shot of the presenter smiling beside the product with a gentle gesture"
    : "Close-up of the product while natural hands show its visible detail";
}

/**
 * Fallback: derive 2–3 compact positive multi-shot clips from an existing V7 Master Prompt.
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
