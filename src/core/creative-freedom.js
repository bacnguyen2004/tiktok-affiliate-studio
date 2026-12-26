import { PRODUCT_LOCK_RULES, PRODUCT_STATE_RULE } from "./video-quality.js";

/** V6 creative direction, also used inside the current nine-section format. */
export const CREATIVE_FREEDOM = "You have creative freedom to direct this like a Vietnamese TikTok creator. Choose the framing, gestures and camera movement that feel spontaneous and personal. Keep one steady speaking pace for the whole video. Timestamps align pictures with speech, never the speaking speed. Choose the shots freely.";
export const FREE_CAMERA = "Choose natural framing, movement and transitions to reveal what matters in each moment. A shot may span several lines. Keep a consistent location, light and product. Avoid repetitive zooms and idle shaking.";
export const FREE_PRESENTER = "Follow the labels in VIDEO STORY. Let the presenter appear naturally for Dialogue. She may handle the product naturally when its size and shape allow, keeping the full item visible. Use Voiceover for a product-detail close-up.";
export const FREE_HANDS = "Hands may enter to provide steady support as pictured. Keep the grip unchanged and details visible.";
export const CREATIVE_BRIEF = [
  "Give this product a specific everyday setting and a reason to look closer. Suggest what the audience should notice, leaving the execution to the video model.",
  "Treat each timestamp as a spoken idea. Let the model decide when to change shots. Avoid shot counts, fixed camera paths, obligatory poses or a repeated presenter routine.",
  "For a difficult interaction suggest a visible detail or the verified finished state. Keep the product physically supported and true to the selected references.",
].join(" ");
export const CREATIVE_SECTIONS = [
  "PRODUCT REFERENCE", "CREATIVE DIRECTION", "CHARACTER", "ENVIRONMENT",
  "VIDEO STORY", "CAMERA AND VISUAL STYLE", "AUDIO AND VOICE PERFORMANCE", "ESSENTIAL REQUIREMENTS",
];


export function hasCreativeSections(text) {
  const lines = String(text).split(/\r?\n/).map(line => line.replace(/[*#]/g, "").trim().toUpperCase()).filter(Boolean);
  let next = 0;
  let previous = -2;
  for (const [i, line] of lines.entries()) {
    const section = CREATIVE_SECTIONS.indexOf(line);
    if (section < 0) continue;
    if (section !== next || i === previous + 1) return false;
    previous = i;
    next++;
  }
  return next === CREATIVE_SECTIONS.length && previous < lines.length - 1;
}

const subjects = {
  decor: {
    tone: "Capture the anticipation of decorating a Vietnamese home for Lunar New Year. Let viewers imagine taking their own festive photographs here.",
    room: "A lived-in Vietnamese living room at Tết. Warm afternoon light brushes a neutral wall, casting delicate shadows behind the finished arrangement. A tea set or a tray of sweets can sit quietly in the distance. Keep unrelated decorations out of the arrangement.",
    details: "Match the shapes, patterns, colors, paper folds, original Vietnamese lettering and illustrations visible on each piece. Keep the exact number of components in one set.",
    rule: "Keep each piece physically attached in the same position on the wall throughout. No floating, appearing or duplicated decorations.",
    gesture: "She can admire the finished arrangement, pose beside it or gesture toward a detail without obscuring it.",
    camera: "Explore a room reveal, a view across the backdrop and the play of side light on the actual materials.",
  },
  dryer: {
    tone: "Make this feel like a Vietnamese beauty creator sharing a useful find at home. Bring out the finish of the dryer against the softer colors of the room.",
    room: "A cozy bedroom vanity in a Vietnamese apartment. Soft daylight meets warm mirror bulbs, a round mirror and natural wood. A few everyday beauty items can soften the background.",
    details: "Match the hair dryer's exact silhouette, finish, proportions, handle, switches and air outlet wherever visible in the references.",
    rule: "Keep one hair dryer in frame. Show only the fittings visible on this variant. Preserve the shape and position of its controls.",
    gesture: "She may hold the dryer comfortably beside her face, adjust her hair or turn her wrist slightly to catch the light.",
    camera: "Explore handheld beauty shots, natural changes of focus and a close look at how the handle meets the body.",
  },
  general: {
    tone: "Make the product feel at home in an everyday Vietnamese routine. Give the viewer a reason to look closer at one distinctive detail.",
    details: "Preserve the outline, scale, materials, surface finish, markings, joints and relative placement of all visible parts.",
    rule: "Keep one selected item or complete set, with the correct component count and physically credible support. Never a second copy of the same item, never a spare detached handle, lid or cord, never extra tools invented to fill a set, and never invented contents.",
    gesture: "She can react to a detail, gesture toward the product or handle it naturally when its size and shape allow.",
    camera: "Try a sense of scale in the real setting, an unexpected angle on a visible feature or a shift of focus that reveals the finish.",
  },
};


export function voiceCue(line, i, last) {
  if (i === last && i) return "Close with an audible smile and a relaxed, inviting cadence.";
  if (/ngàn|nghìn|triệu|đồng(?!\s+(?:hồ|bộ|đều|thời))|₫/i.test(line)) return "Let the price land with a playful lift of surprise. Keep the amount clear.";
  if (!i) return "Start bright and curious, as if catching a friend's attention.";
  if (/bảo hành|đổi trả|đổi hàng/i.test(line)) return "Slow slightly for the policy details, clear and reassuring.";
  if (/chế độ/i.test(line)) return "Lift the pitch slightly on the number of modes, then relax into the explanation.";
  if (/nếp gấp|chiều sâu/i.test(line)) return "Give the words about the folds and depth a little wonder and emphasis.";
  if (/chụp|áo dài|phông/i.test(line)) return "Sound delighted as you picture the photo opportunity.";
  if (/nhớ|mẹo|lưu ý|nên |đừng /i.test(line)) return "Soften into a helpful, caring tip between friends.";
  return i % 2 ? "Sound curious and give the key feature a light emphasis." : "Relax the pace and let the everyday benefit come through warmly.";
}

export function renderCreative(pack, { character, identity, priceRule, delivery, ambient }) {
  const subject = pack.format === "hands" ? subjects.general : subjects[pack.creativeSubject] || subjects.general;
  const title = identity.match(/^Product: (.+)$/m)?.[1]?.split(/,\s+/)[0].replace(/\.$/, "");
  const sku = identity.match(/^Appearance lock: (.+)\.$/m)?.[1];
  const year = pack.productName?.match(/\b20\d{2}\b/)?.[0];
  const label = pack.creativeSubject === "decor"
    ? `the ${sku && pack.skuSummary === sku ? `“${sku}”` : "selected"} Vietnamese Lunar New Year decoration set${year ? " for Tết " + year : ""}`
    : title;
  const story = pack.scenes.map(s => [
    `${s.start}–${s.end} seconds — ${s.beat || "Product moment"}`, s.visual,
    s.spoken === "dialogue" ? "Dialogue:" : "Voiceover:", `"${s.dialogue}"`,
  ].join("\n\n")).join("\n\n");
  const cues = pack.scenes.map((s, i) => `Line ${i + 1} — ${voiceCue(s.dialogue, i, pack.scenes.length - 1)}`);
  const blocks = [
    identity,
    CREATIVE_FREEDOM,
    [character, pack.usesPresenter && FREE_PRESENTER].filter(Boolean).join("\n\n"),
    [pack.environment || subject.room, "Keep the same setting and light direction. Choose authentic background details that support the story and keep the featured item distinct."].filter(Boolean).join("\n\n"),
    story,
    "Realistic modern smartphone footage with natural movement and depth. " + subject.camera + " Choose whichever techniques suit the moment. Cut with the narration and avoid repetitive zooms or a slideshow feel.",
    [
      "One consistent young Vietnamese female voice with a Southern Vietnamese accent. Bright, expressive and conversational. Vary pitch, pace and energy naturally.",
      cues.join("\n"),
      "Begin speaking immediately. Read each quoted line in VIDEO STORY exactly once in order, finishing clearly within 15 seconds. Never read stage directions.",
      delivery, ambient, "No background music. No additional dialogue. No exaggerated sound effects.",
    ].join("\n\n"),
    [...PRODUCT_LOCK_RULES, PRODUCT_STATE_RULE, ...(pack.physicalRules || []).map(rule => "- " + rule), priceRule].join("\n"),
  ];
  return [
    `Create a complete 15-second vertical 9:16 Vietnamese TikTok Shop affiliate video featuring ${label || "the selected product"} in a single generation.`,
    subject.tone,
    ...CREATIVE_SECTIONS.flatMap((title, i) => [title, blocks[i]]),
  ].join("\n\n");
}
