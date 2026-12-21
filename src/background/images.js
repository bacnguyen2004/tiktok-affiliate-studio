/**
 * Image fetching, shrinking, packing for Grok / ChatGPT Web, and pack downloads.
 */

import { uniqueImageUrls } from "../core/image-filter.js";
import { sleep } from "./tabs.js";

const DOWNLOAD_ROOT = "TikTok Products";

export function extFromUrl(url) {
  const m = String(url || "").match(/\.(jpe?g|png|webp|gif|avif)(?:[?#~]|$)/i);
  if (!m) return "jpg";
  const ext = m[1].toLowerCase();
  return ext === "jpeg" ? "jpg" : ext;
}

export function sanitizeFolder(name) {
  return (
    String(name || "unknown")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .trim()
      .slice(0, 80) || "unknown"
  );
}

export function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export async function imageForModel(url, web = false) {
  if (!url) return "";
  if (String(url).startsWith("data:image")) return url;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  if (web && (blob.size < 32 || blob.size > 6000000 || !blob.type.startsWith("image/"))) {
    throw new Error("Ảnh sản phẩm không hợp lệ hoặc lớn hơn 6 MB.");
  }
  if (!web && blob.size > 900000) return url;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export async function shrinkImageBlob(blob, maxEdge = 1280, quality = 0.82) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && blob.size <= 900000 && blob.type === "image/jpeg") {
      bitmap.close?.();
      return blob;
    }
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    return await canvas.convertToBlob({ type: "image/jpeg", quality });
  } catch {
    return blob;
  }
}

/**
 * Fetch and shrink product images in the extension background (bypasses page CORS).
 * Returns { key, storedInSession, count, requestedCount, dataUrls, sourceUrls }.
 */
export async function packChatGptImages(urls = []) {
  const list = uniqueImageUrls(urls).slice(0, 6);
  const items = [];
  const dataUrls = [];
  const sourceUrls = [];
  for (let i = 0; i < list.length; i++) {
    const url = list[i];
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      let blob = await res.blob();
      if (blob.size < 32 || !String(blob.type || "").startsWith("image/")) continue;
      blob = await shrinkImageBlob(blob, 1024, 0.78);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      const ext = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg" }[type] || "jpg";
      const base64 = bytesToBase64(bytes);
      items.push({ name: `product-${i + 1}.${ext}`, type, base64 });
      dataUrls.push(`data:${type};base64,${base64}`);
      sourceUrls.push(url);
    } catch {
      /* skip single failed fetch; caller checks count vs requestedCount */
    }
  }
  if (!items.length) throw new Error("Không tải được ảnh sản phẩm nào để đính kèm.");
  const key = `gptWebImages:${Date.now()}:${crypto.randomUUID()}`;
  let storedInSession = false;
  try {
    await chrome.storage.session.set({ [key]: items });
    storedInSession = true;
  } catch {
    storedInSession = false;
  }
  return { key, storedInSession, count: items.length, requestedCount: list.length, dataUrls, sourceUrls };
}

export async function downloadUrl(url, filename) {
  const safeName = String(filename).replace(/\\/g, "/");
  const id = await chrome.downloads.download({
    url, filename: safeName, conflictAction: "overwrite", saveAs: false,
  });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === "complete") return id;
    if (!item || item.state === "interrupted") throw new Error(item?.error || "Tải tệp bị gián đoạn.");
    await sleep(300);
  }
  throw new Error("Chưa xác nhận tải xong sau 60 giây.");
}

export async function downloadText(filename, text, mime = "application/json") {
  const dataUrl = "data:" + mime + ";charset=utf-8," + encodeURIComponent(text);
  await downloadUrl(dataUrl, filename);
}

function buildDescriptionMd(product) {
  const lines = [
    `# ${product.title || "Product"}`,
    "",
    `- **Product ID:** ${product.productId || ""}`,
    `- **Price:** ${product.priceDisplay || product.price || ""}`,
    `- **Sold:** ${product.sold || ""}`,
    `- **Rating:** ${product.rating || ""}`,
    `- **Brand:** ${product.brand || ""}`,
    `- **Seller:** ${product.seller || ""}`,
    `- **Images:** ${product.galleryCount || 0} (cover ${(product.coverImages || []).length}, selected ${(product.selectedImages || []).length})`,
    `- **URL:** ${product.pageUrl || ""}`,
    `- **Scraped:** ${product.scrapedAt || ""}`,
    "",
    "## Mô tả",
    "",
    product.description || "(không có mô tả)",
    "",
  ];
  if (product.specs) lines.push("## Specs", "", product.specs, "");
  if (product.hashtags?.length) lines.push("## Hashtags", "", product.hashtags.join(" "), "");
  if (product.skus?.length) {
    lines.push("## SKU", "");
    for (const s of product.skus) {
      const label = [s.name, s.id].filter(Boolean).join(" · ") || "sku";
      const price = typeof s.price === "string" ? s.price : "";
      lines.push(price ? `- ${label} — ${price}` : `- ${label}`);
    }
    lines.push("");
  }
  if (product.selectedImages?.length) {
    lines.push("## Ảnh đã chọn (URL)", "");
    product.selectedImages.forEach((u, i) => lines.push(`${i + 1}. ${u}`));
    lines.push("");
  }
  if (product.gallery?.length) {
    lines.push("## Tất cả ảnh (URL)", "");
    product.gallery.forEach((u, i) => lines.push(`${i + 1}. ${u}`));
    lines.push("");
  }
  return lines.join("\n");
}

export async function saveSelectedPack(product, urls, log = () => {}) {
  const selected = (Array.isArray(urls) ? urls : product.selectedImages || []).filter(Boolean);
  if (!selected.length) return { ok: false, error: "Chọn ít nhất 1 ảnh trước khi tải." };

  const id = sanitizeFolder(product.productId || "unknown");
  const folder = `${DOWNLOAD_ROOT}/${id}`;
  const productOut = { ...product, selectedImages: selected };
  const files = [];

  await downloadText(`${folder}/product.json`, JSON.stringify(productOut, null, 2), "application/json");
  files.push("product.json");
  await downloadText(`${folder}/description.md`, buildDescriptionMd(productOut), "text/markdown");
  files.push("description.md");

  let imageCount = 0;
  const failed = [];
  for (let i = 0; i < selected.length; i++) {
    const n = String(i + 1).padStart(2, "0");
    const ext = extFromUrl(selected[i]);
    try {
      await downloadUrl(selected[i], `${folder}/images/selected/ref_${n}.${ext}`);
      files.push(`images/selected/ref_${n}.${ext}`);
      imageCount += 1;
    } catch (e) {
      failed.push(n);
      log(`selected download fail ${n}: ${e.message}`);
    }
  }

  if (!imageCount) return { ok: false, error: "Không tải được ảnh đã chọn.", folder, files, failed };
  return { ok: true, folder, files, imageCount, selectedCount: selected.length, failed };
}
