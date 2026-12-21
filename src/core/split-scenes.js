/** v3.2.0: split a V7 30s Master Prompt into two standalone 15-second single-shot Grok prompts (Cảnh 1 + Cảnh 2). */

import { spokenSyllables } from "./grok-timing.js";
import { MULTI_SHOT_RULE, LEGACY_MULTI_SHOT_RULE_V313, SINGLE_SHOT_RULE } from "./video-quality.js";

export { SINGLE_SHOT_RULE };
export const PART2_CONTINUITY_NOTE =
  "Part 2 of 2 — keep the EXACT same room, tabletop, lighting, presenter face/outfit, and exact product model as Part 1.";
export const PART1_CONTINUITY_NOTE =
  "Part 1 of 2 — this is the first half of a 30-second story; Part 2 will continue in the same room with the same presenter and product.";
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
  return String(text || "").includes("SINGLE CONTINUOUS 15-SECOND SHOT");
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

function stripMultiShot(text) {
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
      .replace(/locked identically across every shot/gi, "locked identically throughout the shot")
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
  }
  let text = stripMultiShot(joinSections(copy));
  // Keep the whole part at 15s even if other sections mention 30 seconds for the video length.
  return text;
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
