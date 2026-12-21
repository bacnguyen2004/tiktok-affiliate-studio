import { readTimelineSpeech } from "./sales-voice.js";
import { CONVERSATIONAL_VOICE, promptSeconds } from "./universal.js";

// A product title can include a second SKU or a gift which must not become a prop.
function itemName(text) {
  return String(text || "").split(/\s*\((?:tặng|gift)|\s+-\s+|\s+\+\s+|\s+tặng\s+/i)[0].trim().slice(0, 110);
}

export function productSetting(value) {
  const place = String(value || "").split(/[;\n]/)[0].trim();
  if (!place || place.length > 140 || /choose a believable|hands?|lifting|pouring|rotating|opening|packaging|bags?|bottles?|jars?/i.test(place)) {
    return "Tidy home setting, soft side daylight, neutral background";
  }
  return place.replace(/[.\s]+$/, "");
}

// Read only the audio from old Director summaries, never the Vietnamese UI labels
// or the separate clip instructions. Keep each line once, in its original order.
export function directorAudio(text) {
  const header = text.match(/^GPT đạo diễn(?: ·)? (\d+) (?:clip Grok|cảnh)/);
  if (!header) return null;
  const blocks = text.split(/\n(?=(?:Clip|Cảnh) \d+ · )/).slice(1);
  if (blocks.length !== Number(header[1])) return [];
  return blocks.map(block => ({
    seconds: Number(block.match(/^(?:Clip|Cảnh) \d+ · (\d+)s/)?.[1]),
    line: block.match(/^Audio:[^\n]*?"([^"\n]+)"[ \t]*$/m)?.[1]?.trim()
      || block.match(/^(?:Dialogue|Voiceover):[ \t]*\n"([^"\n]+)"/m)?.[1]?.trim()
      || "",
    kind: /^Dialogue:[ \t]*$/m.test(block) ? "dialogue" : /^Voiceover:[ \t]*$/m.test(block) ? "voiceover" : "",
  }));
}

// Camera timing is independent of the number of dialogue lines or Director clips.
// The reference cut points are in tenths of a second for a 30-second video.
const cameraBeats = [
  [0,   "front three-quarter at table height", "Góc ba phần tư phía trước, ngang mặt bàn"],
  [28,  "close on a visible reference detail", "Cận chi tiết có trong ảnh gốc"],
  [69,  "slightly higher three-quarter", "Góc ba phần tư từ trên xuống nhẹ"],
  [111, "side close-up of a reference detail", "Cận chi tiết bên hông"],
  [150, "front three-quarter at table height", "Góc ba phần tư ngang mặt bàn"],
  [203, "close on a visible reference detail", "Cận chi tiết có trong ảnh gốc"],
  [258, "steady front three-quarter hero", "Giữ góc ba phần tư toàn sản phẩm"],
];

export function productShots(seconds, hasCharacter) {
  const at = index => index === cameraBeats.length ? seconds : Math.round(cameraBeats[index][0] * seconds / 30) / 10;
  return cameraBeats.map(([, angleEn, actionVi], i) => {
    const presenter = i === 0 && hasCharacter;
    const direction = [
      i === 0 ? "Open on the product." : "Hard cut.",
      angleEn + ".",
      "Exact SKU already resting still; do not pick up, rotate, open or demonstrate it.",
      presenter
        ? "Same presenter remains beside or behind the product, with only natural speech, gaze or a small expression. Hands stay away from it."
        : "Product-only view; no hands in frame.",
      "Show a visible detail relevant to the spoken point only if it matches the reference. Otherwise hold a clear hero view.",
    ].join(" ");
    return { startSec: at(i), endSec: at(i + 1), angleEn, actionVi, direction, subject: presenter ? "presenter" : "product" };
  });
}

/** Single-generation Grok prompt. The source remains editable and is never overwritten. */
export function buildGrokProductPrompt(raw, options = {}) {
  const text = String(raw || "").replace(/\r\n?/g, "\n").trim();
  const clips = directorAudio(text);
  const lines = clips ? clips.map(c => c.line) : readTimelineSpeech(text);
  const seconds = clips ? clips.reduce((sum, c) => sum + c.seconds, 0) : promptSeconds(text);
  const labels = text.match(/^[ \t]*(?:Vietnamese )?(?:Dialogue|Voiceover)[ \t]*:/gim) || [];
  if (!seconds || !lines.length || lines.some(line => !line?.trim()) ||
      (clips ? clips.some(c => !c.seconds) : lines.length !== labels.length)) return null;

  let elapsed = 0;
  const ranges = clips ? clips.map(c => {
    const start = elapsed;
    elapsed += c.seconds;
    return start + "–" + elapsed;
  }) : [...text.matchAll(/^[ \t]*\*{0,2}(\d+(?:[.,]\d+)?\s*[–—-]\s*\d+(?:[.,]\d+)?)\s*seconds?\b/gim)].map(m => m[1]);
  const timed = ranges.length === lines.length;
  const name = itemName(text.match(/^Product:[ \t]*(.+)$/im)?.[1] || options.productName);
  const variant = (text.match(/^(?:Appearance lock|Selected SKU):[ \t]*(.+)$/im)?.[1] || options.variant || "")
    .split(/\. (?:This is|Show only|Do not)/)[0].trim().replace(/\.$/, "");
  const jar = /\bjar\b|h[ũủ]\s*\d/iu.test(variant);
  const place = productSetting(text.match(/^(?:###\s*3\.\s*)?ENVIRONMENT[ \t]*\n\s*([^\n]+)/im)?.[1] || options.environment);
  const presenter = options.hasCharacter === true;
  const person = text.match(/uploaded (?:female )?character reference \(([^)\n]{1,40})\)/i)?.[1];
  if (clips) {
    let cursor = 0;
    const story = clips.flatMap((clip, index) => {
      const start = cursor;
      cursor += clip.seconds;
      const onCamera = clip.kind === "dialogue" || (!clip.kind && presenter && index === 0);
      const last = index === clips.length - 1;
      return [
        start + "–" + cursor + " seconds — " + (index === 0 ? "Opening" : last ? "Closing" : "Product detail " + index),
        "",
        onCamera
          ? "The presenter speaks beside the clearly visible product. Match the uploaded character photo. Keep the product supported and unchanged."
          : "Show a verified exterior detail that fits this line. Keep the complete product clearly visible.",
        "",
        (onCamera ? "Dialogue:" : "Voiceover:"),
        '"' + clip.line + '"',
        "",
      ];
    });
    return [
      "Create one complete " + seconds + "-second vertical 9:16 Vietnamese TikTok Shop video in a single generation. Natural smartphone UGC.",
      "",
      "PRODUCT REFERENCE",
      name && "Product: " + name,
      variant && "Selected SKU: " + variant + ".",
      jar && "Show one sealed jar throughout. The lid stays closed. Keep the original label intact.",
      "The first attached product photo defines the exact model. Use other views only for matching details. Preserve silhouette, proportions, color, finish, markings and part count. Ignore alternative variants, gift artwork and listing graphics.",
      "Keep the exact reference SKU recognizable in the opening and closing views. No duplicates, invented parts or added props.",
      presenter && "Match the presenter to the uploaded character photo. Preserve face, hair, skin texture and proportions.",
      "",
      "ENVIRONMENT",
      place + ". Keep the location and light consistent.",
      "",
      "VIDEO STORY",
      ...story,
      "CAMERA AND VISUAL STYLE",
      "Choose natural framing, camera movement, transitions and gestures for each line. Timestamps guide the pictures only. Keep one setting and the same product.",
      "",
      "AUDIO AND VOICE PERFORMANCE",
      CONVERSATIONAL_VOICE,
      presenter
        ? "Use natural lip sync only when her mouth is visible. The voice does not change on product close-ups."
        : "The voice stays the same when only the product is shown.",
      "No background music.",
      "",
      "ESSENTIAL REQUIREMENTS",
      "Preserve the spoken price verbatim. No extra speech, background music, subtitles, price graphics, overlays or watermarks.",
    ].filter(line => typeof line === "string").join("\n");
  }
  const shots = productShots(seconds, presenter);
  const range = shot => shot.startSec + "–" + shot.endSec;
  const aligned = !clips && timed && ranges.length === shots.length &&
    shots.every((shot, i) => ranges[i].replace(/\s/g, "").replace(/[-—]/, "–").replace(/,/g, ".") === range(shot));
  const originalAudio = text.match(/^(?:###\s*7\.\s*AUDIO|AUDIO AND VOICE PERFORMANCE)[ \t]*\n([\s\S]*?)(?=\n(?:###\s*8\.|ESSENTIAL REQUIREMENTS))/im)?.[1]?.trim();
  const timeline = aligned
    ? shots.flatMap((shot, i) => [
        ranges[i] + " seconds", shot.direction, labels[i].trim(), '"' + lines[i] + '"', "",
      ])
    : [
        "Visual timing only. Keep the original voice track continuous across all cuts.",
        ...shots.map(shot => range(shot) + "s: " + shot.direction),
        "",
        "Spoken lines in original order. These audio cues do not trigger camera cuts.",
        ...lines.flatMap((line, i) => [
          timed && ranges[i] + " seconds",
          clips ? (i === 0 && presenter ? "Dialogue:" : "Voiceover:") : labels[i].trim(),
          '"' + line + '"', "",
        ]),
      ];
  return [
    "Create one complete " + seconds + "-second vertical 9:16 Vietnamese TikTok Shop video in a single generation. Natural smartphone UGC.",
    "",
    "PRODUCT REFERENCE",
    name && "Product: " + name,
    variant && "Selected SKU: " + variant + ".",
    jar && "Show one sealed jar throughout. The lid stays closed. Keep the original label intact.",
    "The first attached product photo defines the exact model. Use other views only for matching details. Preserve silhouette, proportions, color, finish, markings and part count. Ignore alternative variants, gift artwork and listing graphics.",
    "Keep the exact reference SKU stationary on a surface. Show the complete outline in the opening and closing views. No carrying, handling, duplicates, invented parts, simulated results or added props.",
    presenter && "Match " + (person || "the presenter") + " to the uploaded character photo. Preserve face, hair, skin texture and proportions. The presenter appears only in the opening shot.",
    "",
    "ENVIRONMENT",
    place + ". Keep the location, light and item orientation fixed. Only the framing changes.",
    "",
    "VIDEO STORY",
    ...timeline,
    "CAMERA AND VISUAL STYLE",
    "Hard cuts: product hero, detail close-ups, steady closing hero. Use static framing or a tiny camera move. No pans through the room, morphs or walking transitions.",
    "Change angles only at the six marked hard cuts. All views share the same setting and lighting. Keep unseen sides and unverified features out of frame.",
    "",
    "AUDIO AND VOICE PERFORMANCE",
    originalAudio || "One warm Southern Vietnamese female voice. Start immediately. Read each quoted line once, flowing across cuts and sentence breaks. Finish the invitation clearly before the last frame. Soft room tone only.",
    "",
    "ESSENTIAL REQUIREMENTS",
    "Preserve the spoken price verbatim. No extra speech, background music, subtitles, price graphics, overlays or watermarks.",
  ].filter(line => typeof line === "string").join("\n");
}
