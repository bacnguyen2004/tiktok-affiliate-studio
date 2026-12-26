/** v3.2.0: split a V7 30s Master Prompt into two standalone 15-second single-shot Grok prompts (Cảnh 1 + Cảnh 2). */

import { spokenSyllables, grokSpeechSeconds, GROK_END_BUFFER_SECONDS } from "./grok-timing.js";
import { MULTI_SHOT_RULE, LEGACY_MULTI_SHOT_RULE_V313, SINGLE_SHOT_RULE, PRESENTER_PRESENCE_RULE, SILENT_PRESENTER_RULE, CONTINUOUS_MOTION_RULE } from "./video-quality.js";
import { CREATIVE_FREEDOM, FREE_CAMERA } from "./creative-freedom.js";
import { protectProductViews } from "./video-quality.js";

export { SINGLE_SHOT_RULE };
export const PART2_CONTINUITY_NOTE =
  "Part 2 of 2 — a new 15-second UGC take. Keep the exact product from the attached photos (shape, color, parts, count). Scene and room may change. If the presenter is on camera, she holds and presents a handheld item; do not leave it standing idle or hanging. No extra copy and no different SKU.";
export const PART1_CONTINUITY_NOTE =
  "Part 1 of 2 — establish the selected product in its verified configuration for both parts.";
export const SPLIT_PART_SECONDS = 15;
export const PART_SOFT_LIMIT = 55;

const HEADINGS = ["VIDEO OBJECTIVE", "PRODUCT REFERENCE", "CREATIVE DIRECTION", "CHARACTER", "ENVIRONMENT",
  "VIDEO STORY", "CAMERA AND VISUAL STYLE", "AUDIO AND VOICE PERFORMANCE", "ESSENTIAL REQUIREMENTS"];
const BEAT_RE = /^[ \t]*(\d+(?:[.,]\d+)?)\s*[–—-]\s*(\d+(?:[.,]\d+)?)\s*seconds?\b(.*)$/i;
const SPEECH_LABEL_RE = /^[ \t]*(?:Vietnamese )?(Dialogue|Voiceover)\s*:/i;
const OBJECTIVE_RE = /^([ \t]*(?:\*{1,2})?Create (?:a|one) complete )(\d+)([\s‑–-]+seconds?\s+vertical\s+9:16\b)/im;

const num = (s) => Number(String(s).replace(",", "."));
function fmt(n) {
  const r = Math.round(n * 10) / 10;
  return String(r);
}

/** True when the prompt is a split single-shot 15s part. */
export function isSingleShotPrompt(text) {
  const t = String(text || "");
  return t.includes("SINGLE CONTINUOUS 15-SECOND SHOT") || isTenSecondSplitPrompt(t);
}

/** Split the prompt into heading → body sections (keeps order and any preamble). */
function splitSections(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const sections = [];
  let current = { heading: null, lines: [] };
  for (const line of lines) {
    const h = line.trim().replace(/^#+\s*/, "").replace(/\*+/g, "").replace(/:$/, "").trim().toUpperCase();
    if (HEADINGS.includes(h)) {
      sections.push(current);
      current = { heading: h, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  sections.push(current);
  return sections;
}

function joinSections(sections) {
  return sections.map((s) => (s.heading ? s.heading + "\n" + s.lines.join("\n") : s.lines.join("\n")))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Parse VIDEO STORY body into beats. */
export function parseStoryBeats(storyBody) {
  const lines = String(storyBody || "").split("\n");
  const beats = [];
  let preamble = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(BEAT_RE);
    if (m) {
      cur = { start: num(m[1]), end: num(m[2]), header: line, lines: [], label: "", speech: [] };
      beats.push(cur);
      continue;
    }
    if (!cur) { preamble.push(line); continue; }
    cur.lines.push(line);
    const lab = line.match(SPEECH_LABEL_RE);
    if (lab) { cur.label = lab[1]; continue; }
    if (cur.label) {
      const q = line.match(/["“]([^"”]+)["”]/);
      if (q) cur.speech.push(q[1].trim());
      else if (!/^\s*$/.test(line) && cur.speech.length && !/["”]\s*$/.test(cur.speech[cur.speech.length - 1])) cur.speech.push(line.trim());
    }
  }
  for (const b of beats) {
    while (b.lines.length && !b.lines[b.lines.length - 1].trim()) b.lines.pop();
    b.text = b.speech.join(" ");
    b.syllables = spokenSyllables(b.text);
  }
  return { preamble, beats };
}

/** Choose the beat boundary that best balances spoken syllables, keeping beats whole. */
export function chooseSplitIndex(beats) {
  const total = beats.reduce((s, b) => s + b.syllables, 0);
  let best = 1;
  let bestScore = Infinity;
  for (let k = 1; k < beats.length; k += 1) {
    const left = beats.slice(0, k).reduce((s, b) => s + b.syllables, 0);
    const right = total - left;
    // Prefer balance; slightly prefer the closing CTA part to be the shorter one when tied.
    const score = Math.abs(left - right) + (right > left ? 0.5 : 0);
    if (score < bestScore) { bestScore = score; best = k; }
  }
  return best;
}

// Weight of a beat on the timeline: its original length, but never shorter than the time
// Grok needs to say it (~3.6 syllables/s + a short pause), so a long line gets enough screen time.
function beatWeight(b) {
  const orig = Math.max(0, b.end - b.start);
  const need = b.syllables ? b.syllables / 3.6 + 0.3 : 0;
  return Math.max(orig, need, 0.5);
}


/** Split one beat's quoted line at clause boundaries; returns candidate [head, tail] pairs. */
function clauseCandidates(beat) {
  const text = beat.text;
  const out = [];
  const re = /[,;]\s+/g;
  let m;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + 1).trim();
    const tail = text.slice(m.index + m[0].length).trim();
    if (head && tail) out.push([head, tail]);
  }
  return out;
}

function rewriteSpeech(beat, newText) {
  const lines = [...beat.lines];
  const at = lines.findIndex((l) => /["“]/.test(l));
  if (at >= 0) lines[at] = '"' + newText + '"';
  return { ...beat, lines, speech: [newText], text: newText, syllables: spokenSyllables(newText) };
}

function balanceByClause(beats, k) {
  const total = beats.reduce((s, b) => s + b.syllables, 0);
  let best = null;
  // Try the beat that ends part 1 and the beat that starts part 2.
  // Try every beat from the part-1 boundary beat onward: beats before the clause stay in part 1 whole,
  // beats after it stay in part 2 whole, and the clause beat is divided between them.
  for (let idx = Math.max(0, k - 1); idx < beats.length; idx += 1) {
    const beat = beats[idx];
    if (!beat || beat.speech.length !== 1) continue;
    for (const [head, tail] of clauseCandidates(beat)) {
      const h = rewriteSpeech(beat, head);
      const t = rewriteSpeech(beat, tail);
      const first = [...beats.slice(0, idx), h];
      const second = [t, ...beats.slice(idx + 1)];
      if (first.length < 1 || second.length < 1) continue;
      const a = first.reduce((s, b) => s + b.syllables, 0);
      const b2 = total - a;
      const score = Math.abs(a - b2);
      if (!best || score < best.score) best = { first, second, score };
    }
  }
  return best;
}

function renderPartBeats(beats) {
  if (!beats.length) return "";
  const weights = beats.map(beatWeight);
  const span = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const out = [];
  beats.forEach((b, i) => {
    let s = (acc / span) * SPLIT_PART_SECONDS;
    acc += weights[i];
    let e = (acc / span) * SPLIT_PART_SECONDS;
    if (i === 0) s = 0;
    if (i === beats.length - 1) e = SPLIT_PART_SECONDS;
    const tail = b.header.replace(BEAT_RE, "$3");
    out.push(fmt(s) + "–" + fmt(e) + " seconds" + tail, ...b.lines, "");
  });
  return out.join("\n").replace(/\s+$/, "");
}

function singleShotDirection(text) {
  const continuous = "You have creative freedom within one natural, continuous take. Let the spoken ideas guide the rhythm.";
  if (text.includes(CREATIVE_FREEDOM) && !text.includes(CONTINUOUS_MOTION_RULE)) {
    text = text.trimEnd() + "\n" + CONTINUOUS_MOTION_RULE;
  }
  return text.replaceAll(CREATIVE_FREEDOM, continuous)
    .replaceAll(FREE_CAMERA, "Choose natural framing within this take. Keep a consistent location, light and product. Avoid repetitive zooms and idle shaking.");
}

function stripMultiShot(text) {
  text = singleShotDirection(text);
  let out = text.replaceAll(MULTI_SHOT_RULE, SINGLE_SHOT_RULE).replaceAll(LEGACY_MULTI_SHOT_RULE_V313, SINGLE_SHOT_RULE);
  // Any other multi-shot / cut wording (ChatGPT Web drafts, older prompts).
  out = out.split("\n").map((line) => {
    if (/^\s*"/.test(line)) return line;
    if (/\bUse \d+ to \d+ (?:clean |distinct )?(?:camera )?shots\b/i.test(line)
        || /\b(?:multiple|several|various) (?:camera )?(?:shots|cuts)\b.*\bcuts?\b/i.test(line)
        || /\bjoined by (?:clean )?(?:instant |hard )?cuts\b/i.test(line)) return SINGLE_SHOT_RULE;
    return line
      .replace(/;?\s*this does not mean one continuous shot for the whole video\.?/i, "; keep this one continuous shot for the whole 15 seconds.")
      .replace(/\bCut to a verified finished state\b/g, "Show a verified finished state")
      .replace(/\bGive each middle shot\b/g, "Give each moment")
      .replace(/\bKeep the setting and the product consistent\.\s*transitions and gestures/i, "Keep the setting and the product consistent.")
      .replace(/camera movement, transitions and gestures/gi, "camera movement and gestures")
      .replace(/locked identically across every shot/gi, "locked identically throughout this shot")
      .replace(/, including the invitation\./g, ".")
      .replace(/Let speech flow across every picture cut/gi, "Let speech flow naturally through the whole shot");
  }).join("\n");
  // De-duplicate the single-shot rule.
  let seen = false;
  out = out.split("\n").filter((line) => {
    if (line.trim() !== SINGLE_SHOT_RULE) return true;
    if (seen) return false;
    seen = true;
    return true;
  }).join("\n");
  if (!seen) out = out.replace(/\s+$/, "") + "\n" + SINGLE_SHOT_RULE + "\n";
  return out;
}

function buildPart(sections, beats, preamble, part) {
  const copy = sections.map((s) => ({ heading: s.heading, lines: [...s.lines] }));
  const obj = copy.find((s) => s.heading === "VIDEO OBJECTIVE");
  if (obj) {
    let body = obj.lines.join("\n");
    if (OBJECTIVE_RE.test(body)) {
      body = body.replace(OBJECTIVE_RE, (_, a, __, c) => a + SPLIT_PART_SECONDS + c);
    } else {
      body = "\nCreate a complete 15-second vertical 9:16 Vietnamese TikTok Shop affiliate video in a single generation.\n" + body;
    }
    body = body.replace(/\s+$/, "") + "\n" + (part === 2 ? PART2_CONTINUITY_NOTE : PART1_CONTINUITY_NOTE) + "\n";
    obj.lines = body.split("\n");
  }
  const story = copy.find((s) => s.heading === "VIDEO STORY");
  if (story) {
    const pre = preamble.join("\n").replace(/^\n+|\n+$/g, "");
    story.lines = ["", ...(pre ? [pre, ""] : []), ...renderPartBeats(beats).split("\n"), ""];
    if (part === 2) {
      const ch = copy.find((s) => s.heading === "CHARACTER");
      const chText = ch ? ch.lines.join("\n") : "";
      const presenter = ch && !/no person and no hands/i.test(chText) && !/Hands-only/i.test(chText);
      if (presenter) {
        story.lines = story.lines.map((l) =>
          /^\s*(?:Vietnamese )?Voiceover\s*:/i.test(l) ? l.replace(/Voiceover/i, "Dialogue") : l
        );
      }
    }
  }
  return protectProductViews(stripMultiShot(joinSections(copy)));
}

/**
 * Split any V7 Master Prompt into two standalone 15-second single-shot prompts.
 * Returns { ok, scene1, scene2, stats, reason }.
 */
export function splitPromptIntoTwoScenes(promptText) {
  const text = String(promptText || "");
  if (!text.trim()) return { ok: false, scene1: "", scene2: "", stats: null, reason: "empty" };
  const sections = splitSections(text);
  const story = sections.find((s) => s.heading === "VIDEO STORY");
  if (!story) return { ok: false, scene1: "", scene2: "", stats: null, reason: "no_video_story" };
  const { preamble, beats } = parseStoryBeats(story.lines.join("\n"));
  const spoken = beats.filter((b) => b.speech.length);
  if (beats.length < 2 || spoken.length < 2) {
    return { ok: false, scene1: "", scene2: "", stats: { beats: beats.length }, reason: "too_few_beats" };
  }
  let k = chooseSplitIndex(beats);
  let first = beats.slice(0, k);
  let second = beats.slice(k);
  const sylOf = (list) => list.reduce((s, b) => s + b.syllables, 0);
  let clauseSplit = false;
  // If whole beats leave one part too long for 15s (> ~55 syllables) while the other is short,
  // split the boundary beat at a clause (comma / semicolon) so both parts fit inside 15s.
  if (Math.max(sylOf(first), sylOf(second)) > PART_SOFT_LIMIT) {
    const balanced = balanceByClause(beats, k);
    if (balanced && Math.max(sylOf(balanced.first), sylOf(balanced.second)) < Math.max(sylOf(first), sylOf(second))) {
      first = balanced.first;
      second = balanced.second;
      clauseSplit = true;
    }
  }
  const scene1 = buildPart(sections, first, preamble, 1);
  const scene2 = buildPart(sections, second, preamble, 2);
  const syl = (list) => list.reduce((s, b) => s + b.syllables, 0);
  const stats = {
    beats: beats.length,
    splitAt: k,
    totalSyllables: syl(beats),
    scene1Syllables: syl(first),
    scene2Syllables: syl(second),
    scene1Lines: first.flatMap((b) => b.speech),
    scene2Lines: second.flatMap((b) => b.speech),
    clauseSplit,
    allLines: beats.flatMap((b) => b.speech),
  };
  return { ok: true, scene1, scene2, stats, reason: "" };
}

// ---------------------------------------------------------------------------
// v3.3.0: 3 cảnh × 10s (Hook · Toàn SP chỉ tay · CTA)
// ---------------------------------------------------------------------------

export const SPLIT3_PART_SECONDS = 10;
export const SPLIT3_TARGET_MIN = 30;
export const SPLIT3_TARGET_MAX = 36;
export const SPLIT3_WARN_SYLLABLES = 38;

export const SINGLE_SHOT_10_RULES = [
  "SINGLE CONTINUOUS 10-SECOND SHOT (Part 1 of 3 — Hook & Introduction). ONE fixed medium shot. If visible, keep the presenter beside the product resting steadily in its reference position. NO cutaways, NO disembodied hands, NO close-up insert transitions, NO ghost crossfades, NO scene cuts.",
  "SINGLE CONTINUOUS 10-SECOND SHOT (Part 2 of 3 — Product View). ONE steady view of the complete product in its reference position. NO presenter face or head on camera. NO cutaways, NO insert transitions, NO ghost crossfades, NO scene cuts. NEVER invent extra windows, measurement markings, or garbled stickers.",
  "SINGLE CONTINUOUS 10-SECOND SHOT (Part 3 of 3 — Closing Benefit & CTA). ONE fixed medium shot of the complete item. NEVER point an extended index finger directly at the product or camera. NO cutaways, NO ghost crossfades, NO scene cuts. Keep subtle ambient motion to the final frame (no freeze at 0:09–0:10).",
];
export const PART3_CONTINUITY_NOTE =
  "Part 3 of 3 — preserve the exact product appearance and arrangement from Part 1.";
export const PART1_OF3_NOTE =
  "Part 1 of 3 — the opening hook of a 30-second story told in three 10-second single shots.";
export const HANDS_ONLY_CHARACTER_10 =
  "Hands-only product demonstration. No face, no head, and no presenter body on camera. Natural voice-over only.";
export const SPLIT3_SCENE_META = [
  { part: 1, seconds: 10, role: "hook", includeCharacterPhotos: true },
  { part: 2, seconds: 10, role: "closeup", includeCharacterPhotos: false },
  { part: 3, seconds: 10, role: "cta", includeCharacterPhotos: true },
];

/** True when the prompt is a split 10s part of the 3 × 10s mode. */
export function isTenSecondSplitPrompt(text) {
  return /SINGLE CONTINUOUS \d+-SECOND SHOT \(Part [123] of 3/.test(String(text || ""));
}
/** True for the hands-only close-up part (Part 2 of 3). */
export function isHandsOnlyCloseupPrompt(text) {
  return /SINGLE CONTINUOUS \d+-SECOND SHOT \(Part 2 of 3/.test(String(text || ""));
}

// Split a beat's speech into clause pieces at commas / semicolons / sentence ends (never inside "2,5").
function clausePieces(beat) {
  if (beat.speech.length !== 1) return [beat];
  const text = beat.text;
  const pieces = [];
  let last = 0;
  const re = /(?:[,;](?=\s)|[.!?…]+(?=\s|$))\s*/g;
  let m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    const piece = text.slice(last, end).trim();
    if (piece) pieces.push(piece);
    last = end;
  }
  const tail = text.slice(last).trim();
  if (tail) pieces.push(tail);
  if (pieces.length <= 1) return [beat];
  return pieces.map((p, i) => {
    const b = rewriteSpeech(beat, p);
    // Scale the original time span across pieces by syllables for weighting only.
    return { ...b, start: beat.start, end: beat.end, pieceOf: beat, pieceIndex: i };
  });
}

function syllableWeight(b) {
  return Math.max(b.syllables, 0.5);
}


// Merge consecutive clause pieces that came from the same original beat and landed in the same part,
// so a beat is only divided where a part boundary falls.
function mergePieces(part) {
  const out = [];
  for (const b of part) {
    const prev = out[out.length - 1];
    if (prev && b.pieceOf && prev.pieceOf === b.pieceOf) {
      const text = (prev.text + " " + b.text).trim();
      out[out.length - 1] = rewriteSpeech(prev, text);
      out[out.length - 1].pieceOf = b.pieceOf;
    } else {
      out.push(b);
    }
  }
  return out;
}


// v3.4.0: per-scene duration from real spoken syllables.
export const AUTO_SCENE_MIN_SECONDS = 6;
export const AUTO_SCENE_MAX_SECONDS = 15;
export const AUTO_SCENE_BREATHING_SECONDS = 1.5;
export const AUTO_SCENE_WARN_SYLLABLES = Math.floor((AUTO_SCENE_MAX_SECONDS - AUTO_SCENE_BREATHING_SECONDS) * 3.6); // 48

/** Seconds for one single-shot scene: syllables / 3.6 + 1.5s breathing room, clamped to 6–15s. */
export function computeSceneDurationSeconds(syllables) {
  const n = Math.max(0, Number(syllables) || 0);
  return Math.min(AUTO_SCENE_MAX_SECONDS, Math.max(AUTO_SCENE_MIN_SECONDS, Math.ceil(n / 3.6 + AUTO_SCENE_BREATHING_SECONDS)));
}

const NUMBER_WORDS = { 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen", 15: "fifteen" };

function singleShotRuleFor(part, sec) {
  let rule = SINGLE_SHOT_10_RULES[part - 1].replace("SINGLE CONTINUOUS 10-SECOND SHOT", "SINGLE CONTINUOUS " + sec + "-SECOND SHOT");
  if (sec !== 10) {
    rule = rule.replace("no freeze at 0:09–0:10", "no freeze at 0:" + String(sec - 1).padStart(2, "0") + "–0:" + String(sec).padStart(2, "0"));
  }
  return rule;
}

function renderTenSecondBeats(beats, seconds = SPLIT3_PART_SECONDS) {
  if (!beats.length) return "";
  const weights = beats.map(syllableWeight);
  const span = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const out = [];
  beats.forEach((b, i) => {
    let s = (acc / span) * seconds;
    acc += weights[i];
    let e = (acc / span) * seconds;
    if (i === 0) s = 0;
    if (i === beats.length - 1) e = seconds;
    const tail = b.header.replace(BEAT_RE, "$3");
    out.push(fmt(s) + "–" + fmt(e) + " seconds" + tail, ...b.lines, "");
  });
  return out.join("\n").replace(/\s+$/, "");
}

const sylSum = (list) => list.reduce((s, b) => s + b.syllables, 0);

function bestThreeWay(units) {
  let best = null;
  for (let i = 1; i < units.length - 1; i += 1) {
    for (let j = i + 1; j < units.length; j += 1) {
      const parts = [units.slice(0, i), units.slice(i, j), units.slice(j)];
      if (parts.some((p) => !p.some((b) => b.speech.length))) continue;
      const s = parts.map(sylSum);
      const max = Math.max(...s);
      const spread = max - Math.min(...s);
      const score = max * 10 + spread;
      if (!best || score < best.score) best = { parts, s, max, score };
    }
  }
  return best;
}

function stripMultiShot10(text, part, sec = SPLIT3_PART_SECONDS) {
  text = singleShotDirection(text);
  const rule = singleShotRuleFor(part, sec);
  let out = text.replaceAll(MULTI_SHOT_RULE, rule).replaceAll(LEGACY_MULTI_SHOT_RULE_V313, rule).replaceAll(SINGLE_SHOT_RULE, rule);
  out = out.split("\n").map((line) => {
    if (/^\s*"/.test(line)) return line;
    if (/SINGLE CONTINUOUS \d+-SECOND SHOT/.test(line)) return line;
    if (/\bUse \d+ to \d+ (?:clean |distinct )?(?:camera )?shots\b/i.test(line)
        || /\b(?:multiple|several|various) (?:camera )?(?:shots|cuts)\b.*\bcuts?\b/i.test(line)
        || /\bjoined by (?:clean )?(?:instant |hard )?cuts\b/i.test(line)) return rule;
    return line
      .replace(/;?\s*this does not mean one continuous shot for the whole video\.?/i, "; keep this one continuous shot for the whole " + sec + " seconds.")
      .replace(/\bCut to a verified finished state\b/g, "Show a verified finished state")
      .replace(/\bcut to\b/gi, "show")
      .replace(/\bcrossfades?\b/gi, "transitions")
      .replace(/\bGive each middle shot\b/g, "Give each moment")
      .replace(/camera movement, transitions and gestures/gi, "camera movement and gestures")
      .replace(/locked identically across every shot/gi, "locked identically throughout this shot")
      .replace(/, including the invitation\./g, ".")
      .replace(/Let speech flow across every picture cut/gi, "Let speech flow naturally through the whole shot");
  }).join("\n");
  let seen = false;
  out = out.split("\n").filter((line) => {
    if (line.trim() !== rule) return true;
    if (seen) return false;
    seen = true;
    return true;
  }).join("\n");
  if (!seen) out = out.replace(/\s+$/, "") + "\n" + rule + "\n";
  return out;
}

function buildTenSecondPart(sections, beats, preamble, part, sec = SPLIT3_PART_SECONDS) {
  const copy = sections.map((s) => ({ heading: s.heading, lines: [...s.lines] }));
  const obj = copy.find((s) => s.heading === "VIDEO OBJECTIVE");
  if (obj) {
    let body = obj.lines.join("\n");
    if (OBJECTIVE_RE.test(body)) {
      body = body.replace(OBJECTIVE_RE, (_, a, __, c) => a + sec + c);
    } else {
      body = "\nCreate a complete " + sec + "-second vertical 9:16 Vietnamese TikTok Shop affiliate video in a single generation.\n" + body;
    }
    body = body.replace(/\s+$/, "") + "\nDURATION: " + sec + " seconds\n"
      + (part === 3 ? PART3_CONTINUITY_NOTE : part === 1
        ? (sec === 10 ? PART1_OF3_NOTE : "Part 1 of 3 — the opening hook of a sales story told in three single shots.")
        : "Part 2 of 3 — show the entire product as pictured, with all parts unchanged.") + "\n";
    obj.lines = body.split("\n");
  }
  const story = copy.find((s) => s.heading === "VIDEO STORY");
  if (story) {
    const pre = preamble.join("\n").replace(/^\n+|\n+$/g, "");
    let beatsText = renderTenSecondBeats(beats, sec);
    if (part === 2) {
      // Hands-only close-up: no presenter on camera, so every line is voice-over and presenter stage directions go.
      beatsText = beatsText.split("\n")
        .map((l) => (/^\s*Dialogue\s*:/i.test(l) ? "Voiceover:" : l))
        .filter((l) => !(/presenter/i.test(l) && !/^\s*"/.test(l)))
        .join("\n")
        .replace(/\n{3,}/g, "\n\n");
    }
    story.lines = ["", ...(pre ? [pre, ""] : []), ...beatsText.split("\n"), ""];
  }
  if (part === 2) {
    const ch = copy.find((s) => s.heading === "CHARACTER");
    if (ch && !ch.lines.some(line => /no person and no hands/i.test(line))) ch.lines = ["", HANDS_ONLY_CHARACTER_10, ""];
    else if (!ch) {
      const at = copy.findIndex((s) => s.heading === "ENVIRONMENT");
      copy.splice(at >= 0 ? at : copy.length, 0, { heading: "CHARACTER", lines: ["", HANDS_ONLY_CHARACTER_10, ""] });
    }
  }
  const cam = copy.find((s) => s.heading === "CAMERA AND VISUAL STYLE");
  if (cam) {
    const shot = "One steady medium view for " + sec + " seconds. Keep the whole product in view from a verified angle, with all attachment points unchanged.";
    cam.lines = ["", shot, ""];
  }
  let text = stripMultiShot10(joinSections(copy), part, sec);
  if (part === 2) {
    text = text.split("\n").filter((l) => /^\s*"/.test(l)
      || !(l.includes(PRESENTER_PRESENCE_RULE) || l.includes(SILENT_PRESENTER_RULE))).join("\n")
      .replace(/adjusted to the product\. Keep props secondary and avoid prolonged obstruction by the presenter\./,
        "adjusted to the product. Keep props and hands secondary.")
      .replace(/Show the presenter \(matching the attached character photo\)[^\n]*\n?/g, "");
  }
  return protectProductViews(text);
}

/**
 * Split any V7 Master Prompt into three standalone 10-second single-shot prompts
 * (Cảnh 1 Hook · Cảnh 2 hands-only close-up · Cảnh 3 CTA).
 * Returns { ok, scene1, scene2, scene3, scenes, sceneMeta, stats, reason }.
 */
export function splitPromptIntoThreeScenes(promptText, { autoDuration = false } = {}) {
  const fail = (reason, stats = null) => ({ ok: false, scene1: "", scene2: "", scene3: "", scenes: [], sceneMeta: SPLIT3_SCENE_META, stats, reason });
  const text = String(promptText || "");
  if (!text.trim()) return fail("empty");
  const sections = splitSections(text);
  const story = sections.find((s) => s.heading === "VIDEO STORY");
  if (!story) return fail("no_video_story");
  const { preamble, beats } = parseStoryBeats(story.lines.join("\n"));
  const spoken = beats.filter((b) => b.speech.length);
  if (!spoken.length) return fail("no_speech", { beats: beats.length });

  let clauseSplit = false;
  let best = beats.length >= 3 ? bestThreeWay(beats) : null;
  if (!best || best.max > (autoDuration ? AUTO_SCENE_WARN_SYLLABLES : SPLIT3_WARN_SYLLABLES)) {
    const units = beats.flatMap(clausePieces);
    const byClause = units.length >= 3 ? bestThreeWay(units) : null;
    if (byClause && (!best || byClause.max < best.max)) { best = byClause; clauseSplit = true; }
  }
  if (!best) return fail("too_few_parts", { beats: beats.length });
  const [p1, p2, p3] = best.parts.map(mergePieces);
  const syls = [sylSum(p1), sylSum(p2), sylSum(p3)];
  const durations = autoDuration ? syls.map(computeSceneDurationSeconds) : [10, 10, 10];
  const scene1 = buildTenSecondPart(sections, p1, preamble, 1, durations[0]);
  const scene2 = buildTenSecondPart(sections, p2, preamble, 2, durations[1]);
  const scene3 = buildTenSecondPart(sections, p3, preamble, 3, durations[2]);
  const sceneMeta = SPLIT3_SCENE_META.map((m, i) => ({ ...m, seconds: durations[i], durationSec: durations[i] }));
  const stats = {
    beats: beats.length,
    totalSyllables: sylSum(beats),
    scene1Syllables: sylSum(p1),
    scene2Syllables: sylSum(p2),
    scene3Syllables: sylSum(p3),
    sceneSyllables: syls,
    autoDuration: !!autoDuration,
    sceneDurations: durations,
    totalDurationSec: durations.reduce((a, b) => a + b, 0),
    scene1Lines: p1.flatMap((b) => b.speech),
    scene2Lines: p2.flatMap((b) => b.speech),
    scene3Lines: p3.flatMap((b) => b.speech),
    overLimit: syls.map((s) => s > (autoDuration ? AUTO_SCENE_WARN_SYLLABLES : SPLIT3_WARN_SYLLABLES)),
    clauseSplit,
    allLines: beats.flatMap((b) => b.speech),
  };
  return { ok: true, scene1, scene2, scene3, scenes: [scene1, scene2, scene3], sceneMeta, stats, reason: "" };
}


// ---------------------------------------------------------------------------
// v3.3.1: Vietnamese voiceover preview for the Prompt tab ("Lời thoại tiếng Việt").
// ---------------------------------------------------------------------------

export const VOICE_PREVIEW_EMPTY = "Chưa có lời thoại — bấm Tạo Prompt ở trên để xem.";
const PREVIEW_ROLES_10 = ["Cảnh 1 · 10s · Mở hook", "Cảnh 2 · 10s · Toàn SP", "Cảnh 3 · 10s · Chốt CTA"];
const PREVIEW_ROLES_15 = ["Cảnh 1 · 15s", "Cảnh 2 · 15s"];

function masterBeats(promptText) {
  const normalized = String(promptText || "")
    .replace(/^###\s*4\.\s*VIDEO TIMELINE[ \t]*$/gim, "VIDEO STORY")
    .replace(/^###\s*5\.\s*PHYSICAL REALISM LOCK[ \t]*$/gim, "ESSENTIAL REQUIREMENTS")
    .replace(/^[ \t]*\*\*(\d[^\n]*seconds?[^\n]*?)\*\*[ \t]*$/gim, "$1");
  const sections = splitSections(normalized);
  const story = sections.find((s) => s.heading === "VIDEO STORY");
  if (!story) return [];
  return parseStoryBeats(story.lines.join("\n")).beats.filter((b) => b.speech.length);
}

function fmtTime(n) {
  const r = Math.round(n * 10) / 10;
  return String(r);
}

/**
 * Build the Vietnamese spoken-script preview.
 * mode: "30-split3" | "30-split" | "30" | "15" (anything else is treated as "30").
 * Returns { empty, mode, target, totalSyllables, estimatedSeconds, overBudget, blocks, fullText, placeholder }.
 * blocks: [{ title, syllables, warnAt, over, lines: [{ time, label, text }] }]
 */
export function extractVoiceoverPreview(promptText, mode = "30") {
  const m = ["auto-split3", "30-split3", "30-split", "15", "30"].includes(String(mode)) ? String(mode) : "30";
  const target = m === "15" ? 15 : 30;
  const beats = masterBeats(promptText);
  const base = { mode: m, target, placeholder: VOICE_PREVIEW_EMPTY };
  if (!beats.length) {
    return { ...base, empty: true, totalSyllables: 0, estimatedSeconds: 0, overBudget: false, blocks: [], fullText: "" };
  }
  const allLines = beats.flatMap((b) => b.speech);
  const totalSyllables = allLines.reduce((s, l) => s + spokenSyllables(l), 0);
  const speechOnly = grokSpeechSeconds(allLines.join(" "));
  const estimatedSeconds = Math.round(Math.max(0, speechOnly - GROK_END_BUFFER_SECONDS) * 10) / 10;
  const line = (b, text) => ({
    time: fmtTime(b.start) + "–" + fmtTime(b.end) + "s",
    label: /^voiceover$/i.test(b.label) ? "Voiceover" : "Dialogue",
    text,
  });
  let blocks;
  let auto = null;
  if (m === "auto-split3" || m === "30-split3" || m === "30-split") {
    const isAuto = m === "auto-split3";
    const split = m === "30-split" ? splitPromptIntoTwoScenes(promptText) : splitPromptIntoThreeScenes(promptText, { autoDuration: isAuto });
    if (split.ok) {
      const parts = m === "30-split" ? [split.scene1, split.scene2] : split.scenes;
      const titles = m === "30-split" ? PREVIEW_ROLES_15 : PREVIEW_ROLES_10;
      const warnAt = isAuto ? AUTO_SCENE_WARN_SYLLABLES : m === "30-split3" ? SPLIT3_WARN_SYLLABLES : 58;
      blocks = parts.map((scene, i) => {
        const sb = masterBeats(scene);
        const lines = sb.map((b) => line(b, b.speech.join(" ")));
        const syllables = lines.reduce((s, l) => s + spokenSyllables(l.text), 0);
        const durationSec = isAuto ? split.stats.sceneDurations[i] : m === "30-split" ? 15 : 10;
        const title = isAuto ? titles[i].replace(" · 10s · ", " · " + durationSec + "s · ") : titles[i];
        return { title, syllables, warnAt, over: syllables > warnAt, durationSec, lines };
      });
      if (isAuto) auto = { sceneDurations: split.stats.sceneDurations, totalDurationSec: split.stats.totalDurationSec };
    }
  }
  if (!blocks) {
    const lines = beats.map((b) => line(b, b.speech.join(" ")));
    const warnAt = target === 15 ? 66 : 110;
    blocks = [{ title: target === 15 ? "Toàn bộ · 15s" : "Toàn bộ · 30s", syllables: totalSyllables, warnAt, over: totalSyllables > warnAt, lines }];
  }
  return {
    ...base,
    empty: false,
    totalSyllables,
    estimatedSeconds,
    auto,
    overBudget: auto ? blocks.some((b) => b.over)
      : estimatedSeconds + GROK_END_BUFFER_SECONDS > target || totalSyllables > (target === 15 ? 66 : 110),
    blocks,
    fullText: blocks.map((b) => (blocks.length > 1 ? b.title + "\n" : "") + b.lines.map((l) => l.text).join("\n")).join("\n\n"),
  };
}
