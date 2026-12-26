import { finishedView } from "./shot-motion.js";

export const LEGACY_PHOTO_REFERENCE_RULE =
  "Use the product photos only for identity. Film a fresh live scene from frame one. Never display or animate the listing. Discard its layout, background, props, badges, ad text and duplicate depictions on boxes. Preserve genuine product markings.";
export const PHOTO_REFERENCE_RULE =
  "Use the product photos only for identity. Film a fresh live scene from frame one. Never display or animate the listing. Discard size arrows, overlay text, badges, shop graphics and duplicate depictions on boxes. Preserve the physical outline, part count, legs, handles, lids and genuine markings.";
export const LEGACY_PRODUCT_UNIT_LOCK_RULE =
  "Match one SKU throughout. Preserve shape, proportions, material, color, part layout and actual set count. Never combine variants or duplicate parts.";
export const LEGACY_PRODUCT_UNIT_LOCK_RULE_V388 =
  "Match one SKU throughout. Preserve shape, proportions, material, color, part layout and actual set count. Show exactly one physical unit, or the listed bundle count. Never place a second copy of the same item in frame to show another angle. Never add, detach or duplicate a handle, lid, cord, leg, button or other part. Do not invent contents, liquids or food inside the product unless a reference photo of this SKU shows them.";
export const PRODUCT_UNIT_LOCK_RULE =
  "Match one SKU throughout. Preserve shape, proportions, material, color, part layout and actual set count. Show exactly one physical unit, or the listed bundle count. Never place a second copy of the same item in frame to show another angle. Never add, detach or duplicate a handle, lid, cord, leg, button or other part. Do not invent extra tools or pieces to fill a set. Do not invent contents, liquids or food inside the product unless a reference photo of this SKU shows them.";
export const NO_PANEL_TEXT_CLOSEUP_RULE =
  "Prefer a steady view of the whole product. Avoid close-ups of labels, displays and control panels.";
export const FLEXIBLE_PRESENTER_BACKGROUND_RULE =
  "Keep people and surroundings secondary. Leave the product supported, unobstructed and unchanged. Explain functions by voice.";
export const PRODUCT_LOCK_RULES = [PHOTO_REFERENCE_RULE, PRODUCT_UNIT_LOCK_RULE, NO_PANEL_TEXT_CLOSEUP_RULE, FLEXIBLE_PRESENTER_BACKGROUND_RULE];
export const PRODUCT_VIEW = "The complete selected product remains clearly visible in its verified configuration.";

function swapLock(text, legacy, current) {
  if (!text.includes(legacy)) return text;
  if (text.includes(current)) return text.replaceAll(legacy + "\n", "").replaceAll(legacy, "");
  return text.replaceAll(legacy, current);
}

/** Raise saved prompts that still carry the short lock. Safe when the new lock is already present. */
export function upgradeProductUnitLock(text) {
  let out = String(text || "");
  out = swapLock(out, LEGACY_PRODUCT_UNIT_LOCK_RULE, PRODUCT_UNIT_LOCK_RULE);
  out = swapLock(out, LEGACY_PRODUCT_UNIT_LOCK_RULE_V388, PRODUCT_UNIT_LOCK_RULE);
  out = swapLock(out, LEGACY_PHOTO_REFERENCE_RULE, PHOTO_REFERENCE_RULE);
  return swapLock(out, LEGACY_SPEECH_FILL_RULE, SPEECH_FILL_RULE);
}
export const PRODUCT_STATE_RULE = "Use the same finished configuration throughout. Keep attachments, closures, controls and power state as pictured. Leave delicate parts untouched. No split screens or transformations.";
export const PRODUCT_BRIEF_RULE = "Identify the actual sale item in the clearest matching photo. On busy shop posters isolate the physical item from its carton, inset pictures, repeated views, unrelated models, food styling, icons and sales graphics. Count only the verified items in the selected offer. Keep packaging only when it is the product or its actual retail container. Distinguish actual attachments and included accessories from printed depictions. Keep each verified component once in its pictured position. In appearance, describe the visible outline, colors, materials, count and relative positions of distinctive parts. Exclude marketing copy, simulated display values and uncertain details. Rebuild the item in a fresh setting with natural light and real contact shadows. Keep wearable, handheld, mounted, freestanding or bundled items in their correct context.";

// Only test visual directions, never the spoken copy or a SKU name.
export function riskyProductView(text) {
  return !!finishedView(text)
    || /\b(?:show|animate|display|recreate|start (?:on|with)|open (?:on|with)|pan across|zoom into)\b[^.!?\n]{0,38}\b(?:poster|listing|product photo|packaging artwork|shop image|collage)\b/i.test(text)
    || /\b(?:macro|extreme close[- ]?up|tight close[- ]?up|zoom(?:s|ing)? (?:in|into)|(?:close[- ]?up|tight|top[- ]down|fill\w* the frame|focus\w*)[^.!?\n]{0,55}\b(?:panel|controls?|labels?|markings?|lettering|numbers?|buttons?|screens?|displays?|text|logo))\b/i.test(text)
    || /\b(?:opens|closes|unfolds?|detaches?|removes?|removing|lifts?|lifting|plugs? in|twists?|pours?|pouring|shakes?|rotates?|rotating|press(?:es|ing)?|taps?|toggles?|activates?|lights? up|glows?|glowing|changes? modes?|digits? appear)\b/i.test(text);
}

// Apply only to generated visual prose. Preserve timestamps, speech labels, quoted
// lines and manual notes in other sections when normalizing a Web or split draft.
export function protectProductViews(text) {
  let story = false;
  let spoken = false;
  const seen = new Set();
  const lines = upgradeProductUnitLock(text).split("\n").map(line => {
    const trimmed = line.trim().replace(/^[#* \t]+|[*: \t]+$/g, "");
    if (trimmed === "VIDEO STORY") story = true;
    if (trimmed === "CAMERA AND VISUAL STYLE") story = false;
    if (PRODUCT_LOCK_RULES.includes(trimmed)) seen.add(trimmed);
    if (!story) return line;
    if (/^(?:Dialogue|Voiceover)\s*(?::|$)/i.test(trimmed)) {
      spoken = true;
      return line;
    }
    if (/^\d+(?:[.,]\d+)?\s*(?:s(?:econds?)?)?\s*[–—-]\s*\d/i.test(trimmed)) {
      spoken = false;
      return line;
    }
    if (spoken || /["“”]/.test(trimmed)) return line;
    return riskyProductView(trimmed) ? PRODUCT_VIEW : line;
  });
  const missing = PRODUCT_LOCK_RULES.filter(rule => !seen.has(rule));
  const body = lines.join("\n");
  if (!missing.length) return body;
  const reference = /^([#* \t]*PRODUCT REFERENCE[*: \t]*\r?\n)/im;
  if (reference.test(body)) return body.replace(reference, heading => heading + "\n" + missing.join("\n") + "\n");
  return body.trimEnd() + "\n" + missing.join("\n");
}

export const PRESENTER_PRESENCE_RULE =
  "Show the presenter (matching the attached character photo) naturally beside, holding, demonstrating, or framing the product in the opening shot and across the key beats. She stays on camera for Dialogue lines.";
export const HANDS_PRESENCE_RULE =
  "Show natural human hands holding, demonstrating, or framing the product in the opening shot and across the key beats.";

/** v3.1.3 wording, kept only so older saved prompts can be upgraded in place. */
export const LEGACY_MULTI_SHOT_RULE_V313 =
  "Use 4 to 7 distinct camera shots with clean editorial cuts and varied framing across beats; never hold one continuous slow zoom for the entire video.";

// v3.1.4: 3–4 shots with instant cuts only (7 cuts caused drift, ghosting and freezes).
export const MULTI_SHOT_RULE =
  "Use 3 to 4 clean shots in the exact same room, lighting, presenter face and outfit, and exact product model, joined by clean instant cuts only; never hold one continuous slow zoom for the entire video. NEVER use crossfades, dissolves, fades, ghost overlays, or double-exposure transitions.";
export const PHYSICS_NO_SELF_MOVE_RULE =
  "Objects never levitate, detach, slide, or move on their own; every physical action (lifting off a base, opening a lid, pouring, pressing a button) must be performed visibly by the presenter or a human hand, or else show the item resting naturally in its finished state.";
export const NO_TEXT_MORPH_RULE =
  "Never print, morph, or hallucinate spoken specs, numbers, labels, or logos (such as capacity or wattage text) onto the product body; preserve the exact shape, proportions, buttons, and markings shown in the reference photos.";

export const SILENT_PRESENTER_RULE =
  "Keep the presenter's face realistic and consistent with natural warm expressions — prefer natural silent presenter actions (smiling softly, nodding, holding or framing the product naturally while voiceover narrates) over forced close-up talking-head lip-sync, avoiding stiff frozen smiles or out-of-sync mouth flapping.";
export const RELAXED_HANDS_RULE =
  "Keep hands relaxed with natural grips (holding the handle or resting gently beside the product); NEVER point with an extended index finger toward the camera or screen corner.";
export const NO_MICRO_DETAIL_RULE =
  "Avoid extreme close-ups of tiny measurement scales, water-level numbers, or loose dangling power cords. Keep the product's model and proportions consistent throughout.";
export const CONTINUOUS_MOTION_RULE =
  "Maintain subtle, natural motion all the way to the very last frame — never freeze or hold a static still frame while the voiceover is still finishing.";
export const LEGACY_SPEECH_FILL_RULE =
  "Speak every quoted Vietnamese line at one even conversational pace from the first word through the cart line. Never linger on the opening then rush later lines to hit the clock. Timestamps cut pictures only; they do not change speaking speed. A short smile after the cart line is fine.";
export const SPEECH_FILL_RULE =
  "The quoted Vietnamese lines fill the entire runtime. Land the last word of the cart line in the final 0.5 second. Do not add a silent hold, mute smile, or extra beat after speech ends.";
export const GROK_15S_PACE_RULE =
  "For this 15-second video, speak a little briskly. Fill the whole 15 seconds. Land the last quoted word in the final 0.5 second. Do not go silent around second 11.";

export const V314_STABILITY_RULES = [SILENT_PRESENTER_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE];

// v3.2.0: split 2 × 15s mode — each part is one continuous shot.
export const SINGLE_SHOT_RULE =
  "SINGLE CONTINUOUS 15-SECOND SHOT — ONE steady camera angle only. ZERO internal scene cuts, ZERO transitions, ZERO crossfades, ZERO dissolves, ZERO ghost overlays.";
