/** v3.1.5 Grok Vietnamese speaking-pace estimation. */

// ---------------------------------------------------------------------------
// Grok reads Vietnamese at about 3.6 spoken syllables/second (observed ~3.7),
// not the 4.1 words/second the flexible estimate assumed. Numbers, units and
// model codes are read as several syllables (1500W ≈ "một nghìn năm trăm oát").
// ---------------------------------------------------------------------------

export const GROK_SYLLABLES_PER_SECOND = 3.6;
export const GROK_END_BUFFER_SECONDS = 2;

function viUnder100(n) {
  if (n < 10) return 1;
  if (n < 20) return n === 10 || n === 15 ? 1 : 2;
  const unit = n % 10;
  return unit === 0 ? 2 : 3;
}

function viUnder1000(n, full) {
  if (n < 100) return (full ? 2 : 0) + viUnder100(n);
  const rest = n % 100;
  return 2 + (rest === 0 ? 0 : rest < 10 ? 3 : viUnder100(rest));
}

/** Spoken syllables of a non-negative integer read in Vietnamese. */
export function vietnameseNumberSyllables(value) {
  let n = Math.floor(Math.abs(Number(value) || 0));
  if (n < 1000) return viUnder1000(n, false);
  const groups = [];
  while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  let total = 0;
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    if (groups[i] === 0) continue;
    total += viUnder1000(groups[i], i !== groups.length - 1) + (i > 0 ? 1 : 0);
  }
  return total || 1;
}

const UNIT_SYLLABLES = { w: 1, kw: 2, ml: 3, l: 1, g: 1, kg: 2, cm: 2, mm: 2, m: 1, v: 1, mah: 3, gb: 2, tb: 2 };

function digitsSpoken(digits) {
  if (digits.length > 4 && digits.startsWith("0")) return digits.length;
  return vietnameseNumberSyllables(Number(digits));
}

function numberSpoken(raw) {
  const m = raw.match(/^(\d+)(?:[.,](\d+))?$/);
  if (!m) return 1;
  return digitsSpoken(m[1]) + (m[2] != null ? 1 + m[2].length : 0);
}

/**
 * Estimated spoken syllables when Grok reads the text aloud in Vietnamese.
 * Plain words count once; numbers are expanded ("1500" → 4), decimals add "phẩy",
 * units are read ("W" → "oát"), and model codes are spelled out ("GD-ST20" → 6).
 */
export function spokenSyllables(text) {
  const src = String(text || "").normalize("NFC");
  const re = /\d+(?:[.,]\d+)?|[\p{L}]+/gu;
  const tokens = [];
  let m;
  while ((m = re.exec(src))) tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  let total = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i].text;
    const next = tokens[i + 1];
    if (/^\d/.test(tok)) {
      total += numberSpoken(tok);
      const unit = next && /^[A-Za-z]{1,3}$/.test(next.text) ? UNIT_SYLLABLES[next.text.toLowerCase()] : 0;
      const gap = next ? src.slice(tokens[i].end, next.start) : "";
      if (unit && /^[\s-]?$/.test(gap)) { total += unit; i += 1; }
      continue;
    }
    if (next && /^\d/.test(next.text) && /^[A-Za-z]{1,5}$/.test(tok) && tok === tok.toUpperCase()
        && /^[\s-]?$/.test(src.slice(tokens[i].end, next.start))) {
      total += tok.length + numberSpoken(next.text);
      i += 1;
      continue;
    }
    if (/^[A-Z]{1,5}$/.test(tok)) {
      const after = src.slice(tokens[i].end, tokens[i].end + 2);
      const before = tokens[i].start > 0 ? src[tokens[i].start - 1] : "";
      if (/^-[A-Za-z0-9]/.test(after) || before === "-") { total += tok.length; continue; }
    }
    total += 1;
  }
  return total;
}

function pauseSeconds(text) {
  const src = String(text || "");
  const stops = src.match(/[.!?…]+/g)?.length || 0;
  const commas = src.match(/[,;:](?!\d)/g)?.length || 0;
  return stops * 0.25 + commas * 0.12;
}

/** Seconds Grok needs to read the text, including short pauses and a ~2s end buffer. */
export function grokSpeechSeconds(text) {
  const syl = spokenSyllables(text);
  if (!syl) return 0;
  return syl / GROK_SYLLABLES_PER_SECOND + pauseSeconds(text) + GROK_END_BUFFER_SECONDS;
}

// v3.7.0: GPT Director multi-shot clips — fast TikTok affiliate pace (~3.9 spoken syllables/second).
export const DIRECTOR_CLIP_SYLLABLES_PER_SECOND = 3.9;
export const DIRECTOR_CLIP_MIN_SECONDS = 6;
export const DIRECTOR_CLIP_MAX_SECONDS = 12;
export const DIRECTOR_CLIP_TAIL_SECONDS = 0.4;

/**
 * Seconds for one Grok director clip: syllables / 3.9 + a short 0.4s tail, clamped to 6–12s.
 * ~24-31 syllables → 7-8s, ~32-40 syllables → 9-11s, so Grok stays crisp without silent tails.
 */
export function computeClipDurationSeconds(syllables) {
  const n = Math.max(0, Number(syllables) || 0);
  if (!n) return 8;
  const raw = Math.round(n / DIRECTOR_CLIP_SYLLABLES_PER_SECOND + DIRECTOR_CLIP_TAIL_SECONDS);
  return Math.min(DIRECTOR_CLIP_MAX_SECONDS, Math.max(DIRECTOR_CLIP_MIN_SECONDS, raw));
}

const OBJECTIVE_RE = /^([ \t]*(?:\*{1,2})?Create (?:a|one) complete )(\d+)([\s‑–-]+seconds?\s+vertical\s+9:16\b)/im;
const RANGE_RE = /^([ \t]*(?:\*{1,2})?)(\d+(?:[.,]\d+)?)(\s*[–-]\s*)(\d+(?:[.,]\d+)?)((?:\*{1,2})?\s*seconds?\b)/gim;

function fmt(n) {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : String(r);
}

/**
 * v3.1.5: before sending to Grok, make sure a 30s-preset video is not squeezed shorter than
 * Grok can actually read. If the prompt asks for 16–29 seconds and Grok needs >= 25s
 * (expanded syllables at ~3.6/s + pauses + 2s end buffer), stretch it to 30s and rescale
 * every scene timestamp proportionally. Speech is never changed. Idempotent.
 */
export function fitGrokDuration(masterPrompt, { preset = 30 } = {}) {
  const text = String(masterPrompt || "");
  const head = text.match(OBJECTIVE_RE);
  if (!head || Number(preset) === 15) return text;
  // v3.2.0: split single-shot 15s parts are never stretched to 30s.
  if (text.includes("SINGLE CONTINUOUS 15-SECOND SHOT") || /SINGLE CONTINUOUS \d+-SECOND SHOT \(Part [123] of 3/.test(text)) return text;
  const current = Number(head[2]);
  if (!(current > 15 && current < 30)) return text;
  const speech = readQuoted(text).join(" ");
  if (!speech.trim()) return text;
  const needed = grokSpeechSeconds(speech);
  if (needed < 25) return text;
  const target = 30;
  const scale = target / current;
  let out = text.replace(OBJECTIVE_RE, (_, a, __, c) => a + target + c);
  out = out.replace(RANGE_RE, (_, pre, a, dash, b, tail) => {
    const start = Number(String(a).replace(",", ".")) * scale;
    const endRaw = Number(String(b).replace(",", "."));
    const end = Math.abs(endRaw - current) < 0.05 ? target : endRaw * scale;
    return pre + fmt(start) + dash + fmt(end) + tail;
  });
  return out;
}

function readQuoted(text) {
  return Array.from(String(text || "").matchAll(/^[ \t]*(?:Vietnamese )?(?:dialogue|voiceover)[ \t]*:[ \t]*(?:\r?\n[ \t]*){0,2}["“]([^\r\n]*)["”]/gim), (m) => m[1]);
}

/** Alias used by the Grok send path and tests. */
export const enforceGrokDuration = fitGrokDuration;
