/** v3.1.3/v3.1.4 video-quality rules shared by the V7 renderer and the Grok pre-send step. */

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
  "Avoid extreme close-ups of tiny measurement scales, water-level numbers, or loose dangling power cords; keep the product's exact model, silhouette, color, and finish locked identically across every shot with zero background changes.";
export const CONTINUOUS_MOTION_RULE =
  "Maintain subtle, natural motion all the way to the very last frame — never freeze or hold a static still frame while the voiceover is still finishing.";

export const V314_STABILITY_RULES = [SILENT_PRESENTER_RULE, RELAXED_HANDS_RULE, NO_MICRO_DETAIL_RULE, CONTINUOUS_MOTION_RULE];

// v3.2.0: split 2 × 15s mode — each part is one continuous shot.
export const SINGLE_SHOT_RULE =
  "SINGLE CONTINUOUS 15-SECOND SHOT — ONE steady camera angle only. ZERO internal scene cuts, ZERO transitions, ZERO crossfades, ZERO dissolves, ZERO ghost overlays.";
