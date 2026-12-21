/** v3.6.0: choose which product reference images go to Grok. */

export const MAX_GROK_PRODUCT_REFS = 2;

export function cleanRefsOf(project) {
  return (Array.isArray(project?.cleanProductImages) ? project.cleanProductImages : [])
    .filter((img) => img && typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image"));
}

export function cleanRefsActive(project) {
  return project?.useCleanRefsForGrok !== false && cleanRefsOf(project).length > 0;
}

/**
 * Returns { kind: "clean" | "raw", images: string[], cleanCount, rawCount, capped }.
 * Clean studio refs (up to 2) win when enabled; otherwise the selected listing photos,
 * capped to the top 2 in director / split modes.
 */
export function selectProductImagesForGrok(project, options = {}) {
  const selected = (Array.isArray(options.selectedImages) ? options.selectedImages : project?.selectedImages || []).filter(Boolean);
  const clean = cleanRefsOf(project);
  if (cleanRefsActive(project)) {
    const images = clean.slice(0, MAX_GROK_PRODUCT_REFS).map((img) => img.dataUrl);
    return { kind: "clean", images, cleanCount: images.length, rawCount: selected.length, capped: false, labels: clean.slice(0, MAX_GROK_PRODUCT_REFS).map((img) => img.label || "") };
  }
  const cap = options.capRaw !== false;
  const images = cap ? selected.slice(0, MAX_GROK_PRODUCT_REFS) : selected.slice(0, 6);
  return { kind: "raw", images, cleanCount: 0, rawCount: selected.length, capped: cap && selected.length > images.length, labels: [] };
}

export function grokRefSummary(project, options = {}) {
  const r = selectProductImagesForGrok(project, options);
  const withChar = options.withCharacter ? " + ảnh nhân vật" : "";
  if (r.kind === "clean") return "Đang dùng: " + r.images.length + " ảnh SP sạch (OpenAI)" + withChar;
  if (!r.images.length) return "Chưa có ảnh SP — chọn ảnh ở Bước 2.";
  return "Đang dùng: " + r.images.length + " ảnh SP gốc (nên tạo ảnh sạch ở Bước 2)" + withChar;
}
