/**
 * Shared character reference photo helpers (v3.1.3).
 * v2.7.x saved character photos as `referenceImages`; the v3 panel saves them as `images`.
 * Always read both so legacy and v3 characters behave the same.
 */

function photoUrl(item) {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const value = item.dataUrl || item.url || item.src || "";
    return typeof value === "string" ? value.trim() : "";
  }
  return "";
}

/** All saved character photos as data:image URLs, deduplicated, `images` first then `referenceImages`. */
export function extractCharacterPhotos(character) {
  if (!character || typeof character !== "object") return [];
  const out = [];
  const seen = new Set();
  for (const list of [character.images, character.referenceImages]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const url = photoUrl(item);
      if (!url.startsWith("data:image") || seen.has(url)) continue;
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

/** Copy of a character record with `images` and `referenceImages` mirrored to the same photo list. */
export function normalizeCharacterRecord(character) {
  if (!character || typeof character !== "object") return character;
  const photos = extractCharacterPhotos(character);
  return { ...character, images: photos, referenceImages: photos };
}
