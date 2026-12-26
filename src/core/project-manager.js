/**
 * Project lifecycle for Affiliate Studio.
 */

import {
  getProject,
  putProject,
  listProjects,
  deleteProject,
  getDefaultCharacter,
} from "../storage/indexed-db.js";
import { suggestSelectedImages, classifyRoles, fingerprintUrl, productImageFingerprints } from "./image-filter.js";
import { enrichProductFields } from "./product-parser.js";

export const ProjectStatus = {
  NEW: "NEW",
  FETCHING: "FETCHING",
  PRODUCT_READY: "PRODUCT_READY",
  PARTIAL: "PARTIAL",
  IMAGES_SELECTED: "IMAGES_SELECTED",
  PROMPT_READY: "PROMPT_READY",
  GROK_PREPARED: "GROK_PREPARED",
  GENERATING: "GENERATING",
  VIDEO_READY: "VIDEO_READY",
  REVIEWED: "REVIEWED",
  PUBLISHED: "PUBLISHED",
  FAILED: "FAILED",
  PAUSED: "PAUSED",
  CAPTCHA_REQUIRED: "CAPTCHA_REQUIRED",
};

function emptyProject(productId) {
  return {
    productId: String(productId),
    status: ProjectStatus.NEW,
    product: null,
    selectedImages: [],
    characterId: null,
    videos: [],
    analysis: null,
    prompts: null,
    packFolder: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function upsertFromFetch(product, pack, fetchStatus) {
  const enriched = enrichProductFields(product);
  const roles = classifyRoles(enriched);
  enriched.imagesByRole = roles;
  enriched.coverImages = roles.cover;
  enriched.detailImages = roles.detail;
  enriched.relatedImages = roles.related;

  const id = String(enriched.productId || "");
  if (!id || id === "unknown") throw new Error("Thiếu mã sản phẩm TikTok.");
  const existing = await getProject(id);
  // Keep the last usable project when a reload returns no usable gallery.
  if (fetchStatus === "PARTIAL" && !roles.gallery.length && existing?.product?.galleryCount) {
    return existing;
  }
  const productToSave = enriched;
  const selected = suggestSelectedImages(productToSave);

  const status =
    fetchStatus === "CAPTCHA_REQUIRED"
      ? ProjectStatus.CAPTCHA_REQUIRED
      : fetchStatus === "FAILED"
        ? ProjectStatus.FAILED
        : fetchStatus === "PARTIAL" || (productToSave.galleryCount || 0) < 1
          ? ProjectStatus.PARTIAL
          : selected.length
            ? ProjectStatus.IMAGES_SELECTED
            : ProjectStatus.PRODUCT_READY;

  const character = existing?.characterId || existing?.characterDisabled ? null : await getDefaultCharacter();

  const project = {
    ...(existing || emptyProject(id)),
    productId: id,
    status,
    product: productToSave,
    selectedImages: selected,
    packFolder: pack?.folder || existing?.packFolder || null,
    characterId: existing?.characterId || character?.id || null,
    fetchStatus,
    fetchId: crypto.randomUUID(),
    previousDraft: existing?.prompts?.masterPrompt ? {
      masterPrompt: existing.prompts.masterPrompt,
      caption: existing.prompts.caption || "",
      savedAt: existing.updatedAt || new Date().toISOString(),
    } : (existing?.previousDraft || null),
    prompts: existing?.prompts?.history?.length ? { history: existing.prompts.history } : null,
    analysis: null,
  };

  return putProject(project);
}

export async function setSelectedImages(productId, urls, skuIndex) {
  const p = await getProject(productId);
  if (!p?.product) throw new Error("Sản phẩm không còn trong lịch sử.");
  const requested = [...new Set((urls || []).filter(Boolean))];
  const allowed = productImageFingerprints({ ...p.product, selectedImages: [] });
  const hasListing = !!((p.product.gallery?.length || 0) + (p.product.coverImages?.length || 0) +
    (p.product.detailImages?.length || 0));
  if (hasListing && requested.some((url) => !allowed.has(fingerprintUrl(url)))) {
    throw new Error("Ảnh đã chọn không thuộc sản phẩm này. Mở lại sản phẩm và chọn ảnh trong bộ sưu tập của nó.");
  }
  p.selectedImages = requested;
  p.product.selectedImages = p.selectedImages;
  if (skuIndex !== undefined) p.selectedSkuIndex = skuIndex;
  const keepStatus = new Set([
    ProjectStatus.PROMPT_READY,
    ProjectStatus.GROK_PREPARED,
    ProjectStatus.VIDEO_READY,
    ProjectStatus.REVIEWED,
    ProjectStatus.PUBLISHED,
  ]);
  if (!keepStatus.has(p.status)) {
    p.status = p.selectedImages.length >= 1 ? ProjectStatus.IMAGES_SELECTED : ProjectStatus.PRODUCT_READY;
  }
  return putProject(p);
}

export async function setProjectStatus(productId, status, patch = {}) {
  const p = await getProject(productId);
  if (!p?.product) throw new Error("Sản phẩm không còn trong lịch sử.");
  Object.assign(p, patch, { status });
  return putProject(p);
}

export async function savePrompts(productId, prompts, analysis = null) {
  const p = await getProject(productId);
  if (!p?.product) throw new Error("Sản phẩm không còn trong lịch sử.");
  p.prompts = prompts;
  if (analysis) p.analysis = analysis;
  p.status = ProjectStatus.PROMPT_READY;
  return putProject(p);
}

export { getProject, listProjects, deleteProject, putProject };
