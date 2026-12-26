/**
 * Post-scrape image classification & selection helpers (ES module).
 * Scrape.js has parallel junk rules for injection; keep both in sync when changing filters.
 */

const JUNK_RE =
  /avatar|avt-|emoji|badge|sprite|star_shop|top_choice|guarantee|icon_|logo_|watermark|qrcode|qr_code/i;
const BANNER_RE = /resize(?:-png|-webp)?:(\d{3,4}):(\d{2,3})(?:\.|$|\?)/i;
const TINY_RE = /(?:resize|crop)(?:-png|-webp)?:(\d{1,3}):(\d{1,3})/i;

export function fingerprintUrl(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/([a-f0-9]{20,}[^/~]*)/i);
    if (m) return m[1].toLowerCase().replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
    const path = u.pathname
      .replace(/~tplv-[^/]+/i, "")
      .replace(/:\d+:\d+/g, "")
      .replace(/\.(webp|jpeg|jpg|png|heic|image)$/i, "");
    return path.split("/").filter(Boolean).slice(-1)[0] || path;
  } catch {
    return String(url).split("?")[0];
  }
}

export function isJunkImageUrl(url) {
  if (!url || typeof url !== "string") return true;
  if (!/^https?:\/\//.test(url)) return true;
  if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) return true;
  if (JUNK_RE.test(url)) return true;
  if (/tiktokx-cropcenter:\d+:\d+/i.test(url)) return true;
  if (/resize-(?:png|webp):\d{1,2}:\d{1,2}/i.test(url)) return true;
  const tiny = url.match(TINY_RE);
  if (tiny) {
    const w = +tiny[1];
    const h = +tiny[2];
    if (w > 0 && h > 0 && (w < 150 || h < 150) && w < 400 && h < 400) return true;
  }
  const banner = url.match(BANNER_RE);
  if (banner) {
    const w = +banner[1];
    const h = +banner[2];
    if (w >= 600 && h > 0 && w / h >= 4) return true; // wide shop banners
  }
  return false;
}

export function preferLargeVariant(url) {
  return String(url)
    .replace(/~tplv-([^/:]+)-resize-webp:\d+:\d+/i, "~tplv-$1-resize-webp:1200:1200")
    .replace(/~tplv-([^/:]+)-resize:\d+:\d+/i, "~tplv-$1-resize:1200:1200");
}

export function normalizeGallery(urls, max = 80) {
  const seen = new Set();
  const out = [];
  for (const url of urls || []) {
    if (isJunkImageUrl(url)) continue;
    const fp = fingerprintUrl(url);
    if (seen.has(fp)) continue;
    seen.add(fp);
    out.push(preferLargeVariant(url));
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Suggest listing photos for Step 2: prefer cover, then detail; skip related/junk.
 * @param {{ cover?: string[], detail?: string[], gallery?: string[], selectedImages?: string[] }} product
 * @param {{ max?: number }} opts
 */
export function suggestSelectedImages(product, opts = {}) {
  const max = opts.max ?? 8;
  if (Array.isArray(product?.selectedImages) && product.selectedImages.length) {
    const listing = productImageFingerprints({ ...product, selectedImages: [] });
    const hasListing = !!((product?.gallery?.length || 0) +
      (product?.coverImages?.length || product?.imagesByRole?.cover?.length || 0) +
      (product?.detailImages?.length || product?.imagesByRole?.detail?.length || 0));
    const selected = normalizeGallery(product.selectedImages, max)
      .filter((url) => !hasListing || listing.has(fingerprintUrl(url)));
    if (selected.length) return selected;
  }
  const cover = product?.imagesByRole?.cover || product?.coverImages || [];
  const detail = product?.imagesByRole?.detail || product?.detailImages || [];
  const gallery = product?.gallery || [];
  const related = new Set((product?.relatedImages || product?.imagesByRole?.related || []).map(fingerprintUrl));
  const candidates = gallery.filter((url) => !related.has(fingerprintUrl(url)));
  return normalizeGallery([...cover, ...detail, ...candidates], max);
}

/** Fingerprints of listing images that belong to this product (not related/junk). */
export function productImageFingerprints(product) {
  const related = new Set(
    (product?.relatedImages || product?.imagesByRole?.related || []).map(fingerprintUrl),
  );
  const junk = new Set((product?.junkImages || product?.imagesByRole?.junk || []).map(fingerprintUrl));
  // Allowlist = gallery/cover/detail only. Never selectedImages (can carry another SP).
  const raw = [
    ...(product?.gallery || []),
    ...(product?.coverImages || product?.imagesByRole?.cover || []),
    ...(product?.detailImages || product?.imagesByRole?.detail || []),
    ...((product?.skus || []).map((s) => s?.image).filter(Boolean)),
  ];
  const out = new Set();
  for (const url of raw) {
    if (!url || typeof url !== "string") continue;
    if (!/^https?:\/\//.test(url)) continue;
    if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(url)) continue;
    if (JUNK_RE.test(url)) continue;
    const fp = fingerprintUrl(url);
    if (!fp || related.has(fp) || junk.has(fp)) continue;
    out.add(fp);
  }
  return out;
}

function foldSkuName(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parsedSkuIndex(skuIndex) {
  if (skuIndex === "" || skuIndex == null || skuIndex === "page") return null;
  const idx = Number(skuIndex);
  if (!Number.isInteger(idx) || idx < 0) return null;
  return idx;
}

function isComboSkuName(name) {
  const n = foldSkuName(name);
  return /\bcombo\b/.test(n) || /2\s*choi/.test(n);
}

const COLOR_TOKENS = new Set(
  "xam xanh den trang do vang hong nau cam tim bac kem be ghi navy gold silver white black red blue green grey gray pink brown orange purple yellow".split(" "),
);

function skuNameTokens(name) {
  return foldSkuName(name).split(/[^a-z0-9]+/).filter(Boolean);
}

function colorTokens(name) {
  return skuNameTokens(name).filter((w) => COLOR_TOKENS.has(w));
}

/** Same-color piece SKUs that belong with a combo poster (dẹt + tròn xám, not xanh). */
function comboPieceImages(skus, comboIdx) {
  const combo = skus[comboIdx];
  if (!combo || !isComboSkuName(combo.name)) return [];
  const colors = colorTokens(combo.name);
  const pieces = [];
  skus.forEach((sku, i) => {
    if (i === comboIdx || !sku?.image || isComboSkuName(sku.name)) return;
    if (colors.length) {
      const pieceColors = colorTokens(sku.name);
      if (!colors.every((c) => pieceColors.includes(c))) return;
    }
    pieces.push(sku);
  });
  if (!colors.length && (pieces.length < 1 || pieces.length > 3)) return [];
  return pieces.map((sku) => sku.image);
}

/** SKU chip URLs: enlarge first, skip the gallery junk/tiny filter. */
function keepSkuUrl(url) {
  if (!url || typeof url !== "string") return "";
  if (!/^https?:\/\//.test(url)) return "";
  const large = preferLargeVariant(url);
  if (!/(ibyteimg|tiktokcdn|byteimg|ttcdn)/i.test(large)) return "";
  if (/avatar|avt-|emoji|badge|sprite|qrcode|qr_code/i.test(large)) return "";
  return large;
}

function keepSkuUrls(urls, max = 4) {
  const seen = new Set();
  const out = [];
  for (const url of urls || []) {
    const large = keepSkuUrl(url);
    if (!large) continue;
    const fp = fingerprintUrl(large);
    if (!fp || seen.has(fp)) continue;
    seen.add(fp);
    out.push(large);
    if (out.length >= max) break;
  }
  return out;
}

/** Pick a SKU when the UI still says «sản phẩm gốc» but Kích thước thumbs exist. */
export function inferSkuIndex(product, selected) {
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  if (!skus.length) return null;
  const selectedFps = new Set((selected || []).map((url) => fingerprintUrl(url)).filter(Boolean));
  const hits = [];
  skus.forEach((sku, i) => {
    if (!sku?.image) return;
    if (selectedFps.has(fingerprintUrl(sku.image))) hits.push(i);
  });
  if (hits.length) {
    const comboHit = hits.find((i) => isComboSkuName(skus[i]?.name));
    if (comboHit != null) return comboHit;
    return hits[0];
  }
  const combo = skus.findIndex((sku) => sku?.image && isComboSkuName(sku.name));
  if (combo >= 0) return combo;
  const withImg = skus.findIndex((sku) => keepSkuUrl(sku?.image));
  return withImg >= 0 ? withImg : null;
}

export function resolvedSkuIndex(project, extra) {
  for (const candidate of [extra, project?.selectedSkuIndex, project?.prompts?.pack?.selectedSkuIndex]) {
    const idx = parsedSkuIndex(candidate);
    if (idx != null) return idx;
  }
  return inferSkuIndex(project?.product, project?.selectedImages || []);
}

/** Selected Kích thước thumb. Combo adds same-color piece thumbs (not gallery). */
export function identityImagesForSku(product, skuIndex) {
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  const idx = parsedSkuIndex(skuIndex);
  if (idx == null || idx >= skus.length) return [];
  const sku = skus[idx];
  if (!sku?.image) return [];
  const urls = [sku.image, ...comboPieceImages(skus, idx)];
  return keepSkuUrls(urls, 4);
}

/** SKU identity for Grok. Empty = no Kích thước chip; caller uses gallery/ranking. */
export function skuPhotosForGrok(project, extraSkuIndex) {
  return identityImagesForSku(project?.product, resolvedSkuIndex(project, extraSkuIndex));
}

/**
 * Final Grok product list. Kích thước identity only — combo may be 2–4 thumbs.
 * Never expand to gallery/selectedImages.
 */
export function pickGrokProductUrls(project, panelUrls = [], extraSkuIndex) {
  const skuImgs = skuPhotosForGrok({
    ...project,
    selectedSkuIndex: extraSkuIndex ?? project?.selectedSkuIndex,
  });
  if (skuImgs.length) return skuImgs.slice(0, 4);
  const hasSkuThumbs = (project?.product?.skus || []).some((s) => keepSkuUrl(s?.image));
  if (hasSkuThumbs) return [];
  const panel = (Array.isArray(panelUrls) ? panelUrls : []).filter(Boolean);
  if (panel.length) return panel;
  return grokReferenceImages(project);
}

/** Put the selected SKU's Kích thước thumb first; drop other SKU thumbs. */
export function preferSkuIdentityImages(product, selected, skuIndex) {
  const identity = identityImagesForSku(product, skuIndex);
  if (identity.length) return identity;
  const idx = parsedSkuIndex(skuIndex);
  if (idx == null) return normalizeGallery(selected, 8);
  const skus = Array.isArray(product?.skus) ? product.skus : [];
  const mine = skus[idx]?.image;
  const others = new Set(
    skus
      .filter((s, i) => i !== idx && s?.image)
      .map((s) => fingerprintUrl(s.image))
      .filter(Boolean),
  );
  let list = (selected || []).filter((url) => !others.has(fingerprintUrl(url)));
  if (mine) {
    const mineFp = fingerprintUrl(mine);
    list = [mine, ...list.filter((url) => fingerprintUrl(url) !== mineFp)];
  }
  return normalizeGallery(list, 8);
}

/** Normalized listing URLs for this product (display / fallback). */
export function productImagePool(product) {
  const allowed = productImageFingerprints(product);
  const raw = [
    ...(product?.gallery || []),
    ...(product?.coverImages || product?.imagesByRole?.cover || []),
    ...(product?.detailImages || product?.imagesByRole?.detail || []),
    ...((product?.skus || []).map((s) => s?.image).filter(Boolean)),
    ...(product?.selectedImages || []),
  ];
  return normalizeGallery(raw.filter((url) => allowed.has(fingerprintUrl(url))), 80);
}

/**
 * Keep only images for this product. Prefer the user's selection when it still
 * matches the listing; otherwise fall back to saved selectedImages / suggestions.
 */
export function resolveProductImageUrls(product, preferred = [], max = 6) {
  const allowed = productImageFingerprints(product);
  const pick = (urls) => {
    const out = [];
    const seen = new Set();
    for (const url of urls || []) {
      const key = String(url || "").trim();
      if (!key) continue;
      const fp = fingerprintUrl(key);
      if (!allowed.has(fp) || seen.has(fp)) continue;
      seen.add(fp);
      // Keep the listing URL as-is — rewriting size often 404s when attaching from Grok.
      out.push(key);
      if (out.length >= max) break;
    }
    return out;
  };
  const fromPreferred = pick(preferred);
  if (fromPreferred.length) return fromPreferred;
  const preferredGiven = (preferred || []).filter(Boolean);
  const skuFps = new Set(
    (product?.skus || []).map((s) => s?.image && fingerprintUrl(s.image)).filter(Boolean),
  );
  // SKU thumb was requested. Do not substitute the 7-image gallery.
  if (preferredGiven.length && skuFps.size) return [];
  const fromSaved = pick(product?.selectedImages || []);
  if (fromSaved.length) return fromSaved;
  return suggestSelectedImages({ ...product, selectedImages: [] }, { max }).slice(0, max);
}

function validPhotoIndices(raw, length, maxItems) {
  if (!Array.isArray(raw) || !raw.length || raw.length > maxItems) return null;
  if (raw.some((i) => !Number.isInteger(i) || i < 1 || i > length)) return null;
  return raw;
}

// Grok gets selected listing photos (v3.8.9). Writer ranking puts the
// clearest matching views first and drops skipPhotos. When the writer
// named referencePhotos, send only those (no leftover other-variant
// shots). Empty filter keeps the ordered list. A later change to the
// selection invalidates ranking.
export function grokReferenceImages(project, selected = project?.selectedImages || []) {
  const list = (Array.isArray(selected) ? selected : []).filter(Boolean);
  const { pack, localDraft } = project?.prompts || {};
  const skuImgs = skuPhotosForGrok({ ...project, selectedImages: list });
  const hasSkuThumbs = (project?.product?.skus || []).some((s) => keepSkuUrl(s?.image));
  if (hasSkuThumbs && skuImgs.length) return skuImgs;
  const source = pack?.referenceSource;
  const bound = localDraft?.source === "gpt_writer_local_prompt"
    && pack?.boundProductId === project?.productId
    && Array.isArray(source) && source.length === list.length
    && source.every((url, i) => url === list[i]);
  if (!bound) return list;
  const picks = validPhotoIndices(pack?.direction?.referencePhotos, list.length, 3);
  const skip = validPhotoIndices(pack?.direction?.skipPhotos, list.length, list.length);
  let ordered = list;
  if (picks) {
    const preferred = [];
    const seen = new Set();
    for (const i of picks) {
      const url = list[i - 1];
      if (!url || seen.has(url)) continue;
      seen.add(url);
      preferred.push(url);
    }
    if (preferred.length) ordered = preferred;
  }
  if (!skip) return ordered;
  const keep = new Set(picks || []);
  const drop = new Set(skip.filter((i) => !keep.has(i)));
  if (!drop.size) return ordered;
  const filtered = ordered.filter((url) => !drop.has(list.indexOf(url) + 1));
  return filtered.length ? filtered : ordered;
}

export function classifyRoles(product) {
  const cover = normalizeGallery(product?.coverImages || product?.imagesByRole?.cover || [], 24);
  const detail = normalizeGallery(product?.detailImages || product?.imagesByRole?.detail || [], 40);
  const related = normalizeGallery(product?.relatedImages || product?.imagesByRole?.related || [], 40);
  const junk = normalizeGallery(product?.junkImages || product?.imagesByRole?.junk || [], 40);
  const all = normalizeGallery([...(product?.gallery || []), ...cover, ...detail], 80);
  return {
    cover: cover.length ? cover : all.slice(0, product?.expectedCoverCount || 12),
    detail,
    related,
    junk,
    gallery: all,
  };
}
