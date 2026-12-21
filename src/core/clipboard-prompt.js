/**
 * Strict validation for Master Prompt V7 pasted from clipboard or captured from ChatGPT.
 * Prevents arbitrary >=400-char clipboard text from overwriting a project's Master Prompt.
 */

const V7_SECTION_PATTERNS = [
  { key: "objective", re: /(?:^|\n)\s*[#*]*\s*(?:VIDEO OBJECTIVE|MỤC TIÊU VIDEO|1\.\s*(?:PRODUCT IDENTITY LOCK|VIDEO GOAL))\b/i },
  { key: "product", re: /(?:^|\n)\s*[#*]*\s*(?:PRODUCT REFERENCE|PRODUCT IDENTITY(?:\s+LOCK)?|SẢN PHẨM)\b/i },
  { key: "direction", re: /(?:^|\n)\s*[#*]*\s*(?:CREATIVE DIRECTION|CHARACTER(?:\s+LOCK)?|ENVIRONMENT)\b/i },
  { key: "story", re: /(?:^|\n)\s*[#*]*\s*(?:VIDEO STORY|VIDEO TIMELINE|TIMELINE|KỊCH BẢN|SCENE\s*1)\b/i },
  { key: "voice", re: /(?:^|\n)\s*[#*]*\s*(?:VOICEOVER|DIALOGUE|AUDIO(?:\s+AND\s+VOICE\s+PERFORMANCE)?|FINAL VOICE SCRIPT)\b/i },
  { key: "camera", re: /(?:^|\n)\s*[#*]*\s*(?:CAMERA(?:\s+AND\s+(?:VISUAL STYLE|EDITING))?|PHYSICAL REALISM LOCK)\b/i },
  { key: "requirements", re: /(?:^|\n)\s*[#*]*\s*(?:ESSENTIAL REQUIREMENTS|FINAL QUALITY CONTROL|CONTENT COMPLIANCE|NEGATIVE PROMPT)\b/i },
];

const OPENING_PATTERN = /(?:Create (?:a|one) complete\s+(?:\d+-second|vertical)|VIDEO OBJECTIVE|1\.\s*PRODUCT IDENTITY LOCK)/i;

/**
 * Inspect whether text has genuine Master Prompt V7/V6 structure.
 * @param {string} raw
 * @returns {{ ok: boolean, matchedSections: string[], length: number, reason: string }}
 */
export function inspectClipboardPrompt(raw) {
  const text = String(raw || "").trim();
  if (text.length < 350) {
    return {
      ok: false,
      matchedSections: [],
      length: text.length,
      reason: "Nội dung quá ngắn để là Master Prompt V7 (cần ít nhất 350 ký tự và đủ các mục cấu trúc).",
    };
  }
  const sections = text.replace(/^[ \t]*#{1,6}[ \t]*\d+\.[ \t]+/gm, "");
  const matchedSections = V7_SECTION_PATTERNS
    .filter(({ re }) => re.test(sections))
    .map(({ key }) => key);

  const hasOpening = OPENING_PATTERN.test(text);
  const hasCoreSection = matchedSections.includes("objective")
    || matchedSections.includes("story")
    || matchedSections.includes("voice");

  if (matchedSections.length < 3 || (!hasOpening && matchedSections.length < 4) || !hasCoreSection) {
    return {
      ok: false,
      matchedSections,
      length: text.length,
      reason: "Văn bản không đúng cấu trúc Master Prompt V7 (thiếu các mục như VIDEO OBJECTIVE, VIDEO STORY, VOICEOVER/AUDIO, ESSENTIAL REQUIREMENTS).",
    };
  }

  return {
    ok: true,
    matchedSections,
    length: text.length,
    reason: "",
  };
}

/**
 * Boolean check for clipboard/captured Master Prompt V7.
 * @param {string} text
 * @returns {boolean}
 */
export function looksLikeMasterPromptV7(text) {
  return inspectClipboardPrompt(text).ok;
}
